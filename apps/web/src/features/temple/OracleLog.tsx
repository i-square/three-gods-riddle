import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { cx } from '@/lib/cx'
import { useGameStore } from '@/state/gameStore'
import { GOD_COLORS } from '@/three/palette'
import { GodBadge } from '@/components/ui/GodBadge'

/** 神谕录：这一局到目前为止的全部问答。进行中只列问答本身——神的"内心活动"要终局后才公开。 */
export function OracleLog() {
  const { t } = useTranslation()
  const moves = useGameStore((state) => state.game?.moves)

  if (!moves || moves.length === 0) {
    return <p className="text-sm text-bone-dim">{t('game.logEmpty')}</p>
  }

  return (
    <ol className="space-y-1">
      {moves.map((move) => (
        <li
          key={move.seq}
          className="log-entry"
          style={{ '--god-color': GOD_COLORS[move.god] } as CSSProperties}
        >
          <GodBadge god={move.god} className="mt-1" />
          <div className="min-w-0">
            <p className="kicker mb-1">
              {t('game.stepOf', { seq: move.seq })} ·{' '}
              {t('game.logTo', { god: t(`gods.${move.god}`) })}
            </p>
            <p className="font-serif text-[15px] leading-relaxed text-bone">{move.question}</p>
            {move.answer === 'silence' && move.reason && (
              <p className="mt-1 text-xs leading-relaxed text-mist">
                {t(`game.reason.${move.reason}`)}
              </p>
            )}
            {!move.consumed && <p className="mt-1 text-xs text-gold">{t('game.freeQuestion')}</p>}
          </div>
          <span className={cx('log-entry__word', move.answer === 'silence' && 'text-bone-dim')}>
            {move.answer === 'silence' ? t('game.silence') : move.answer.toUpperCase()}
          </span>
        </li>
      ))}
    </ol>
  )
}
