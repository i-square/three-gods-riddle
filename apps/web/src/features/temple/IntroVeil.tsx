import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cx } from '@/lib/cx'
import { useReducedMotion } from '@/lib/useReducedMotion'
import { useGameStore } from '@/state/gameStore'

/** 与样式里幕布淡出的时长保持一致。 */
const VEIL_MS = 3400
const SKIP_FADE_MS = 500

/** 开场：殿门合拢的一瞬。到点自动散去，点一下可以提前散去。 */
export function IntroVeil() {
  const { t } = useTranslation()
  const enter = useGameStore((state) => state.enterDeliberation)
  const reduced = useReducedMotion()
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(enter, reduced ? 400 : VEIL_MS)
    return () => window.clearTimeout(timer)
  }, [enter, reduced])

  return (
    <button
      type="button"
      className={cx('intro-veil', leaving && 'intro-veil--out')}
      onClick={() => {
        setLeaving(true)
        window.setTimeout(enter, SKIP_FADE_MS)
      }}
      aria-label={t('game.introSkip')}
    >
      <span className="title-display max-w-3xl px-6 text-2xl leading-relaxed sm:text-4xl">
        <span className="ink-reveal block">{t('game.introLine')}</span>
        <span className="mt-6 block text-xs tracking-[0.4em] text-mist">{t('game.introSkip')}</span>
      </span>
    </button>
  )
}
