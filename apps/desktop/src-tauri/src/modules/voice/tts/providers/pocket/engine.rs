//! Carga e síntese do Pocket TTS sobre o `ptts`, o mesmo runtime do Phonon (Rust puro, processador).
//!
//! O laço de geração segue o do binário oficial em Rust (`kyutai-labs/pocket-tts`, MIT): o texto entra
//! no estado da voz, o modelo produz um quadro de 80 ms por passo até o fim da fala e uma segunda
//! thread decodifica os quadros em áudio enquanto os próximos saem.

use std::collections::HashMap;
use std::path::Path;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;

use ptts::flow_lm::{FlowLMState, NormalRng, StepInput};
use ptts::tok::Tok;
use ptts::tts_model::{prepare_text_prompt, split_into_best_sentences, TTSConfig, TTSModel, TTSState};
use ptts::Tokenizer;
use xn::{CpuDevice, Tensor, Unquantized};

use crate::modules::voice::tts::abort_registry::CancelHandle;
use crate::modules::voice::tts::providers::ptts_threads;

use super::voice_state::{VoiceState, HEADS, HEAD_DIM};

/// `f32`: as rotinas de 8 bits do `xn` dependem de instruções escolhidas na compilação, e o app sai
/// para x86-64 genérico.
type Weights = Unquantized<f32, CpuDevice>;
type Latent = Tensor<f32, CpuDevice>;

const FRAME_RATE: f64 = 12.5;
const TEMPERATURE: f32 = 0.3;
const EOS_THRESHOLD: f32 = -4.0;
/// O sinal de fim pode disparar antes de a fala começar; os primeiros quadros o ignoram.
const MIN_FRAMES_BEFORE_EOS: usize = 6;

/// O tokenizador é usado dentro do modelo e fora dele (corte em frases).
struct SharedTok(Arc<Tok>);

impl Tokenizer for SharedTok {
    fn encode(&self, text: &str) -> xn::Result<Vec<u32>> {
        self.0.encode(text)
    }

    fn decode(&self, tokens: &[u32]) -> xn::Result<String> {
        self.0.decode(tokens)
    }
}

pub(super) struct Engine {
    model: TTSModel<Weights>,
    tokenizer: Arc<Tok>,
}

/// A arquitetura publicada em `pocket_tts/config/portuguese*.yaml`; só o número de camadas varia.
fn config(layers: usize) -> Result<TTSConfig, String> {
    serde_json::from_value(serde_json::json!({
        "flow_lm": {
            "d_model": HEADS * HEAD_DIM, "num_heads": HEADS, "num_layers": layers, "dim_feedforward": 4096,
            "max_period": 10000.0, "n_bins": 4000, "lut_dim": 1024, "flow_dim": 512, "flow_depth": 6, "ldim": 32,
        },
        "mimi": {
            "channels": 1, "sample_rate": 24000, "frame_rate": FRAME_RATE, "dimension": 512,
            "quantizer_dimension": 32, "quantizer_output_dimension": 512, "n_filters": 64, "n_residual_layers": 1,
            "ratios": [6, 5, 4], "kernel_size": 7, "last_kernel_size": 3, "residual_kernel_size": 3,
            "dilation_base": 2, "compress": 2, "transformer_d_model": 512, "transformer_num_heads": 8,
            "transformer_num_layers": 2, "transformer_layer_scale": 0.01,
            // O pacote oficial conta a posição atual nas 250 do contexto; o `ptts`, só as anteriores.
            "transformer_context": 249,
            "transformer_max_period": 10000.0, "transformer_dim_feedforward": 2048,
            "downsample_channel_wise": false, "inner_dim": 32,
        },
        "lsd_decode_steps": 1,
        "eos_threshold": EOS_THRESHOLD,
        "model_id": null,
    }))
    .map_err(|e| e.to_string())
}

/// Aspas e parênteses não estão no treino do modelo em português; travessão vira pausa.
fn clean(text: &str) -> String {
    text.chars().filter(|c| !"\"“”„«»()[]".contains(*c)).map(|c| if matches!(c, '–' | '—') { ',' } else { c }).collect()
}

fn frame_budget(tokens: usize) -> usize {
    ((tokens as f64 / 3.0 + 2.0) * FRAME_RATE).ceil() as usize
}

impl Engine {
    pub fn load(weights: &Path, tokenizer: &Path, layers: usize) -> Result<Self, String> {
        ptts_threads::start();
        let load = || -> xn::Result<Self> {
            let tokenizer = Arc::new(Tok::open(tokenizer)?);
            let vb = ptts::loader::load_weights::<Weights>(weights, &CpuDevice)?;
            let config = config(layers).map_err(xn::Error::msg)?;
            let model = TTSModel::load(&vb, Box::new(SharedTok(Arc::clone(&tokenizer))), &config, &HashMap::new())?;
            Ok(Self { model, tokenizer })
        };
        load().map_err(|e| e.to_string())
    }

    pub fn sample_rate(&self) -> u32 {
        self.model.sample_rate() as u32
    }

    pub fn speak(&self, voice: &VoiceState, text: &str, cancel: &CancelHandle) -> Result<Vec<f32>, String> {
        let mut pcm = Vec::new();
        for sentence in split_into_best_sentences(&*self.tokenizer, &clean(text), None).map_err(|e| e.to_string())? {
            pcm.extend(self.sentence(voice, &sentence, cancel).map_err(|e| e.to_string())?);
            if cancel.is_cancelled() {
                return Err("TTS cancelled".to_string());
            }
        }
        Ok(pcm)
    }

    fn sentence(&self, voice: &VoiceState, sentence: &str, cancel: &CancelHandle) -> xn::Result<Vec<f32>> {
        let (prompt, tail) = prepare_text_prompt(sentence);
        let tokens = self.tokenizer.encode(&prompt)?;
        let budget = frame_budget(tokens.len());
        let transformer = voice.transformer.with_seq_budget(voice.len + tokens.len() + budget)?;
        let mut state = TTSState { flow_lm_state: FlowLMState::new(transformer, None) };
        self.model.prompt_text(&mut state, &tokens)?;
        let (sender, receiver) = channel();
        std::thread::scope(|scope| {
            let decoder = scope.spawn(move || self.decode(receiver));
            let generated = self.frames(&mut state, budget, tail + 2, sender, cancel);
            let pcm = decoder.join().unwrap_or_else(|_| Err(xn::Error::msg("o decodificador parou")));
            generated.and(pcm)
        })
    }

    /// `sender` cai no fim da função: é o que encerra o decodificador.
    fn frames(&self, state: &mut TTSState<Weights>, budget: usize, tail: usize, sender: Sender<Latent>, cancel: &CancelHandle) -> xn::Result<()> {
        let mut rng = NormalRng::new(TEMPERATURE, rand::random())?;
        let mut previous: Option<Latent> = None;
        let mut last_frame = budget;
        let mut frame = 0;
        while frame < last_frame && !cancel.is_cancelled() {
            let input = previous.as_ref().map_or(StepInput::Bos { batch: 1 }, StepInput::Latent);
            let (latent, is_end) = self.model.generate_step(state, input, &mut rng)?;
            if is_end && frame >= MIN_FRAMES_BEFORE_EOS {
                last_frame = last_frame.min(frame + tail);
            }
            if sender.send(latent.clone()).is_err() {
                break;
            }
            previous = Some(latent);
            frame += 1;
        }
        Ok(())
    }

    /// Decodifica de uma vez tudo o que já chegou; espera quando a fila esvazia.
    fn decode(&self, receiver: Receiver<Latent>) -> xn::Result<Vec<f32>> {
        let mut state = self.model.init_mimi_state(1)?;
        let mut pcm = Vec::new();
        while let Ok(first) = receiver.recv() {
            let batch: Vec<Latent> = std::iter::once(first).chain(receiver.try_iter()).collect();
            let latents = Tensor::cat(&batch.iter().collect::<Vec<_>>(), 1)?;
            pcm.extend(self.model.decode_latent(&latents, &mut state)?.to_vec()?);
        }
        fade_in(&mut pcm, self.model.sample_rate() / 200);
        Ok(pcm)
    }
}

/// Os 5 ms iniciais do decodificador têm um degrau que se ouve como um estalo em cada frase.
fn fade_in(pcm: &mut [f32], len: usize) {
    for (index, sample) in pcm.iter_mut().take(len).enumerate() {
        *sample *= index as f32 / len as f32;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quotes_never_reach_the_model_and_dashes_become_a_pause() {
        assert_eq!(clean("“Oi” (tudo bem) — disse ela"), "Oi tudo bem , disse ela");
    }

    #[test]
    fn both_published_sizes_build_a_valid_config() {
        for layers in [6, 24] {
            assert_eq!(config(layers).unwrap().flow_lm.num_layers, layers);
        }
    }
}
