import type { NormalizedRect } from '@mika/sdk/contracts'
import { useRef, useState } from 'react'

export type DrawMode = 'crop' | 'redact'

type Props = {
  preview: string
  alt: string
  mode: DrawMode
  crop: NormalizedRect | null
  redactions: NormalizedRect[]
  onCrop: (rect: NormalizedRect) => void
  onRedact: (rect: NormalizedRect) => void
}

const MIN_SIDE = 0.01
const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** Retângulo normalizado entre dois pontos (qualquer direção de arrasto). */
export function rectBetween(a: { x: number; y: number }, b: { x: number; y: number }): NormalizedRect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

const boxStyle = (r: NormalizedRect) => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.w * 100}%`,
  height: `${r.h * 100}%`,
})

/** A captura com arrasto para marcar o recorte (contorno) ou uma tarja (caixa preta). */
export function ScreenAskCanvas({ preview, alt, mode, crop, redactions, onCrop, onRedact }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [start, setStart] = useState<{ x: number; y: number } | null>(null)
  const [draft, setDraft] = useState<NormalizedRect | null>(null)

  const point = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return { x: 0, y: 0 }
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }
  }
  const finish = () => {
    if (draft && draft.w > MIN_SIDE && draft.h > MIN_SIDE) (mode === 'crop' ? onCrop : onRedact)(draft)
    setStart(null)
    setDraft(null)
  }

  return (
    <div
      ref={box}
      className="relative inline-block cursor-crosshair touch-none select-none"
      data-testid="screen-ask-canvas"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        setStart(point(e))
      }}
      onPointerMove={(e) => start && setDraft(rectBetween(start, point(e)))}
      onPointerUp={finish}
    >
      <img src={preview} alt={alt} draggable={false} className="block max-h-[62cqh] max-w-full rounded-xl" />
      {crop && <div className="pointer-events-none absolute border-2 border-accent" style={boxStyle(crop)} />}
      {redactions.map((r) => (
        <div
          key={`${r.x}:${r.y}:${r.w}:${r.h}`}
          className="pointer-events-none absolute bg-black"
          style={boxStyle(r)}
        />
      ))}
      {draft && (
        <div
          className={`pointer-events-none absolute border-2 border-dashed ${mode === 'crop' ? 'border-accent' : 'border-danger bg-black/70'}`}
          style={boxStyle(draft)}
        />
      )}
    </div>
  )
}
