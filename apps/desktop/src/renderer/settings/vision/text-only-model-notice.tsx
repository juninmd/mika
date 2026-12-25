import { EyeOff } from 'lucide-react'
import type { Translate } from '../../src/hooks/useI18n'
import { useModelProfile } from '../llm/use-model-profile'

/** Shown only when the provider DENIES image input; an undeclared model (`null`) may still read them. */
export function TextOnlyModelNotice({ t, provider, model }: { t: Translate; provider: string; model: string }) {
  const { imageInput } = useModelProfile(provider, model)
  if (imageInput !== false) return null
  return (
    <div
      role="alert"
      className="my-3 flex items-start gap-2.5 rounded-xl border border-warn-rim bg-warn-soft p-3 text-caption leading-snug text-text-main"
    >
      <EyeOff size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-warn" />
      <p className="min-w-0 break-words">{t('settings.vision.readiness.modelTextOnly', { model })}</p>
    </div>
  )
}
