//! Threads do `ptts` (Phonon e Pocket TTS).
//!
//! Sem isto o `xn` abre uma thread por núcleo e as deixa girando à espera do próximo operador. Com o
//! avatar disputando o processador, 4 threads em 4 núcleos falaram 25% mais devagar que 2; com a
//! máquina livre, as duas empatam (Pocket TTS leve, 2,4x o tempo real).

use xn::threadpool::{start_pool_with, PoolConfig};

/// Acima de 4 o repasse entre threads custa mais que o cálculo, segundo o binário oficial do Pocket TTS.
const MAX: usize = 4;
/// Uma só faz 1,9x o tempo real onde duas fazem 2,4x.
const MIN: usize = 2;

fn width(budget: usize) -> usize {
    budget.clamp(MIN, MAX)
}

/// Chamar antes de carregar um modelo: vale o primeiro pool aberto no processo, os outros são ignorados.
pub fn start() {
    let workers = width(crate::modules::system::governor::onnx_threads()) - 1;
    // `spawn` entra em pânico se o sistema negar a thread, e a carga do modelo devolve o erro. Seguir com
    // uma a menos travaria a primeira fala, porque o pool espera por todas.
    start_pool_with(PoolConfig { workers, spin_budget: None }, |worker| {
        std::thread::spawn(worker);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn speech_never_takes_every_core_nor_falls_to_a_single_thread() {
        assert_eq!([1, 2, 3, 8].map(width), [2, 2, 3, 4]);
    }
}
