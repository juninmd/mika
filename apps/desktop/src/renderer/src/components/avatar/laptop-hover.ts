/** Shows the laptop is clickable; `onLaptop` takes canvas fractions (0..1). */
export function attachLaptopHover(
  target: HTMLElement,
  onLaptop: (xFrac: number, yFrac: number) => boolean,
): () => void {
  const onMove = (event: PointerEvent) => {
    const { left, top, width, height } = target.getBoundingClientRect()
    if (!width || !height) return
    target.style.cursor = onLaptop((event.clientX - left) / width, (event.clientY - top) / height) ? 'pointer' : ''
  }
  target.addEventListener('pointermove', onMove)
  return () => target.removeEventListener('pointermove', onMove)
}
