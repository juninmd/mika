//! Uma voz do Pocket TTS: o estado do transformer logo depois de ouvir a gravação de referência, no
//! formato que o pacote oficial exporta (por camada, `cache` `[2, 1, tempo, cabeças, dim]` com chaves
//! e valores, e `offset` com quantas posições valem). Toda fala parte de uma cópia dele.
//!
//! Leitura portada de `import_state` do binário oficial em Rust (`kyutai-labs/pocket-tts`, MIT).

use std::path::Path;

use ptts::transformer::{LayerAttentionState, StreamingMHAState, StreamingTransformerState};
use safetensors::tensor::{Dtype, TensorView};
use safetensors::SafeTensors;
use xn::{CpuDevice, Tensor};

pub(super) const HEADS: usize = 16;
pub(super) const HEAD_DIM: usize = 64;

pub(super) struct VoiceState {
    pub transformer: StreamingTransformerState<f32, CpuDevice>,
    /// Posições ocupadas pela voz.
    pub len: usize,
}

fn floats(view: &TensorView<'_>) -> Result<Vec<f32>, String> {
    if view.dtype() != Dtype::F32 {
        return Err(format!("voz em {:?}, esperado F32", view.dtype()));
    }
    Ok(view.data().chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
}

fn used_positions(view: &TensorView<'_>, capacity: usize) -> Result<usize, String> {
    let bytes: [u8; 8] = view.data().get(..8).and_then(|b| b.try_into().ok()).ok_or("offset da voz ilegível")?;
    let used = usize::try_from(i64::from_le_bytes(bytes)).map_err(|e| e.to_string())?;
    if used == 0 || used > capacity {
        return Err(format!("a voz diz usar {used} de {capacity} posições"));
    }
    Ok(used)
}

fn layer(file: &SafeTensors<'_>, index: usize) -> Result<StreamingMHAState<f32, CpuDevice>, String> {
    let read = |name: &str| file.tensor(&format!("transformer.layers.{index}.self_attn/{name}")).map_err(|e| e.to_string());
    let cache = read("cache")?;
    let [2, 1, capacity, HEADS, HEAD_DIM] = cache.shape()[..] else {
        return Err(format!("camada {index} da voz tem forma {:?}", cache.shape()));
    };
    let used = used_positions(&read("offset")?, capacity)?;
    let values = floats(&cache)?;
    let row = HEADS * HEAD_DIM;
    let plane = |start: usize| {
        Tensor::from_vec(values[start..start + used * row].to_vec(), (1, used, HEADS, HEAD_DIM), &CpuDevice).map_err(|e| e.to_string())
    };
    Ok(StreamingMHAState { k_cache: plane(0)?, v_cache: plane(capacity * row)?, current_end: used, ring: None })
}

pub(super) fn parse(bytes: &[u8], layers: usize) -> Result<VoiceState, String> {
    let file = SafeTensors::deserialize(bytes).map_err(|e| e.to_string())?;
    let states = (0..layers).map(|index| layer(&file, index)).collect::<Result<Vec<_>, _>>()?;
    let len = states.first().map_or(0, |state| state.current_end);
    let layer_states = states.into_iter().map(LayerAttentionState::FlowLm).collect();
    Ok(VoiceState { transformer: StreamingTransformerState { layer_states }, len })
}

pub(super) fn read(path: &Path, layers: usize) -> Result<VoiceState, String> {
    parse(&std::fs::read(path).map_err(|e| e.to_string())?, layers)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Uma camada com `capacity` posições: chaves valem a posição, valores valem a posição negativa.
    fn voice_file(capacity: usize, used: i64) -> Vec<u8> {
        let row = HEADS * HEAD_DIM;
        let plane = |sign: f32| (0..capacity * row).map(move |i| sign * (i / row) as f32);
        let cache: Vec<u8> = plane(1.0).chain(plane(-1.0)).flat_map(f32::to_le_bytes).collect();
        let offset = used.to_le_bytes();
        let shape = vec![2, 1, capacity, HEADS, HEAD_DIM];
        let views = [
            ("transformer.layers.0.self_attn/cache", TensorView::new(Dtype::F32, shape, &cache).unwrap()),
            ("transformer.layers.0.self_attn/offset", TensorView::new(Dtype::I64, vec![1], &offset).unwrap()),
        ];
        safetensors::serialize(views, None).unwrap()
    }

    #[test]
    fn only_the_used_positions_become_the_voice() {
        let voice = parse(&voice_file(4, 3), 1).unwrap();
        assert_eq!(voice.len, 3);
        let LayerAttentionState::FlowLm(state) = &voice.transformer.layer_states[0] else { panic!("camada errada") };
        let last = |tensor: &Tensor<f32, CpuDevice>| *tensor.to_vec().unwrap().last().unwrap();
        assert_eq!(state.k_cache.dims(), &[1, 3, HEADS, HEAD_DIM]);
        assert_eq!((last(&state.k_cache), last(&state.v_cache)), (2.0, -2.0));
    }

    /// A voz de 6 camadas carregada no modelo de 24 falaria ruído: tem de falhar na leitura.
    #[test]
    fn a_voice_of_another_model_or_with_a_bad_offset_is_rejected() {
        assert!(parse(&voice_file(4, 3), 2).is_err());
        assert!(parse(&voice_file(4, 5), 1).is_err());
        assert!(parse(&voice_file(4, 0), 1).is_err());
        assert!(parse(b"nao e um safetensors", 1).is_err());
    }
}
