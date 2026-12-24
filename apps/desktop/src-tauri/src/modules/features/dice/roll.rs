//! Sorteio e seleção dos dados.
//!
//! Usa `rand::rng()` (CSPRNG do SO) por padrão; com seed, `StdRng` determinístico para repetir
//! uma rolagem de mesa ou teste. A seleção preserva a ordem original em `kept`/`dropped`.

use rand::{RngExt, SeedableRng};

use super::notation::{RollSpec, Selection};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RollOutcome {
    pub rolls: Vec<u32>,
    pub kept: Vec<u32>,
    pub dropped: Vec<u32>,
    pub total: i64,
}

/// Sorteia os dados da especificação e aplica seleção + modificador.
pub fn roll(spec: &RollSpec, rng: &mut impl RngExt) -> RollOutcome {
    let rolls: Vec<u32> = (0..spec.count)
        .map(|_| rng.random_range(1..=spec.sides))
        .collect();
    let keep_mask = kept_mask(&rolls, spec.selection);
    let mut kept = Vec::with_capacity(rolls.len());
    let mut dropped = Vec::new();
    for (index, &value) in rolls.iter().enumerate() {
        if keep_mask[index] {
            kept.push(value);
        } else {
            dropped.push(value);
        }
    }
    let total = kept.iter().map(|&v| i64::from(v)).sum::<i64>() + i64::from(spec.modifier);
    RollOutcome {
        rolls,
        kept,
        dropped,
        total,
    }
}

/// Rolagem reproduzível: mesma seed + mesma notação geram o mesmo resultado.
pub fn roll_seeded(spec: &RollSpec, seed: u64) -> RollOutcome {
    let mut rng = rand::rngs::StdRng::seed_from_u64(seed);
    roll(spec, &mut rng)
}

/// Rolagem com a entropia do SO (não reproduzível).
pub fn roll_random(spec: &RollSpec) -> RollOutcome {
    let mut rng = rand::rng();
    roll(spec, &mut rng)
}

/// Máscara de quais posições ficam; empate desempata pelo índice, então a seleção é estável.
fn kept_mask(rolls: &[u32], selection: Selection) -> Vec<bool> {
    let mut mask = vec![true; rolls.len()];
    let mut indices: Vec<usize> = (0..rolls.len()).collect();
    match selection {
        Selection::All => return mask,
        Selection::KeepHighest(n) | Selection::DropHighest(n) => {
            indices.sort_by(|&a, &b| rolls[b].cmp(&rolls[a]).then(a.cmp(&b)));
            let keep = n as usize;
            if matches!(selection, Selection::KeepHighest(_)) {
                mask.fill(false);
                for &index in indices.iter().take(keep) {
                    mask[index] = true;
                }
            } else {
                for &index in indices.iter().take(keep) {
                    mask[index] = false;
                }
            }
        }
        Selection::KeepLowest(n) | Selection::DropLowest(n) => {
            indices.sort_by(|&a, &b| rolls[a].cmp(&rolls[b]).then(a.cmp(&b)));
            let count = n as usize;
            if matches!(selection, Selection::KeepLowest(_)) {
                mask.fill(false);
                for &index in indices.iter().take(count) {
                    mask[index] = true;
                }
            } else {
                for &index in indices.iter().take(count) {
                    mask[index] = false;
                }
            }
        }
    }
    mask
}

#[cfg(test)]
mod tests {
    use super::super::notation::parse;
    use super::*;

    #[test]
    fn reseeded_rolls_repeat_and_respect_bounds() {
        let spec = parse("3d6+2").unwrap();
        let first = roll_seeded(&spec, 42);
        let second = roll_seeded(&spec, 42);
        assert_eq!(first, second);
        assert_eq!(first.rolls.len(), 3);
        assert!(first.rolls.iter().all(|&v| (1..=6).contains(&v)));
        assert_eq!(first.dropped, Vec::<u32>::new());
        assert_eq!(
            first.total,
            first.rolls.iter().map(|&v| i64::from(v)).sum::<i64>() + 2
        );
        assert_ne!(roll_seeded(&spec, 43).rolls, first.rolls);
    }

    #[test]
    fn keep_highest_drops_lowest_and_vice_versa() {
        // 2d6kh1: mantém o maior; total = maior + modificador.
        let spec = parse("2d6kh1+1").unwrap();
        for seed in 0..50 {
            let outcome = roll_seeded(&spec, seed);
            assert_eq!(outcome.kept.len(), 1);
            assert_eq!(outcome.dropped.len(), 1);
            assert!(outcome.kept[0] >= outcome.dropped[0], "seed {seed}");
            assert_eq!(outcome.total, i64::from(outcome.kept[0]) + 1, "seed {seed}");
        }
        let low = parse("4d6dl1").unwrap();
        for seed in 0..50 {
            let outcome = roll_seeded(&low, seed);
            assert_eq!(outcome.dropped.len(), 1);
            assert_eq!(outcome.dropped[0], *outcome.rolls.iter().min().unwrap());
            assert_eq!(outcome.kept.len(), 3);
        }
    }

    #[test]
    fn rng_range_covers_every_face_without_bias_blowups() {
        let spec = parse("1d6").unwrap();
        let mut counts = [0u32; 6];
        for seed in 0..6000 {
            let value = roll_seeded(&spec, seed).rolls[0];
            counts[(value - 1) as usize] += 1;
        }
        // 6000 rolagens: nenhuma face some e desvios extremos (> 30%) são improváveis.
        for (face, &count) in counts.iter().enumerate() {
            assert!(count > 700 && count < 1300, "face {}: {}", face + 1, count);
        }
    }

    #[test]
    fn random_roll_stays_in_range_for_extreme_limits() {
        let spec = parse("100d1000-1000000").unwrap();
        let outcome = roll_random(&spec);
        assert_eq!(outcome.rolls.len(), 100);
        assert!(outcome.rolls.iter().all(|&v| (1..=1000).contains(&v)));
        assert_eq!(
            outcome.total,
            outcome.rolls.iter().map(|&v| i64::from(v)).sum::<i64>() - 1_000_000
        );
    }
}
