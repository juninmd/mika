/** Limita o valor exibido do slider ao intervalo [min, max]; NaN cai no mínimo. */
export function clampSliderValue(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.min(max, Math.max(min, value))
}
