import { Check, X } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { GOD_IDS } from '@three-gods/oracle'
import type { GodId, Language, Role, RolesMap, Word } from '@three-gods/shared'
import { GodBadge } from '@/components/ui/GodBadge'
import { cx } from '@/lib/cx'
import { ROLE_COLORS } from '@/three/palette'

interface TruthBoardProps {
  identities: RolesMap
  language: Language
  /** 玩家当初的判决；中辍的对局没有判决。 */
  verdict: RolesMap | null
}

/** 终局后公开的真相：三神各是谁、两个词各是什么意思，以及玩家判对了哪些。 */
export function TruthBoard({ identities, language, verdict }: TruthBoardProps) {
  const { t } = useTranslation()

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {GOD_IDS.map((god) => (
          <TruthCard key={god} god={god} role={identities[god]} judged={verdict?.[god] ?? null} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border border-line bg-ink-950/60 px-5 py-3 lg:flex-col lg:py-4">
        <span className="kicker">{t('game.languageTitle')}</span>
        <Word meaning={language.yes} label={t('game.yesWord')} />
        <Word meaning={language.no} label={t('game.noWord')} />
      </div>
    </div>
  )
}

function TruthCard({ god, role, judged }: { god: GodId; role: Role; judged: Role | null }) {
  const { t } = useTranslation()
  const color = ROLE_COLORS[role]
  const correct = judged === null ? null : judged === role

  return (
    <div
      className="border bg-ink-950/60 px-2 py-4 text-center"
      data-god={god}
      style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)` } as CSSProperties}
    >
      <GodBadge god={god} role={role} className="size-8" />
      <p
        className="mt-3 font-display text-xs font-semibold leading-relaxed tracking-[0.12em]"
        style={{ color }}
      >
        {t(`roles.${role}`)}
      </p>
      {judged && (
        <p
          className={cx(
            'mt-2 flex items-center justify-center gap-1 text-xs',
            correct ? 'text-god-b' : 'text-false',
          )}
          title={t('game.yourVerdict')}
        >
          {correct ? (
            <Check className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <X className="size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            <span className="sr-only">
              {t(correct ? 'game.verdictCorrect' : 'game.verdictWrong')} ·{' '}
            </span>
            <span>{t(`roles.${judged}`)}</span>
          </span>
        </p>
      )}
    </div>
  )
}

/** 一个神词与它的含义。 */
function Word({ meaning, label }: { meaning: Word; label: string }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="font-display text-2xl font-bold tracking-wider text-gold-bright">
        {meaning.toUpperCase()}
      </span>
      <span className="text-xs text-mist">{label}</span>
    </span>
  )
}
