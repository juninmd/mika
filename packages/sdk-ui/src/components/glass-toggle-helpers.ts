/** Com hideLabel só o rótulo vira sr-only: descrição e erro de salvar continuam visíveis. */
export function toggleTextClasses(hideLabel: boolean): { wrapper: string; label: string } {
  return {
    wrapper: 'min-w-0 flex-1',
    label: hideLabel ? 'sr-only' : 'text-[13px] font-medium leading-none text-text-main',
  }
}
