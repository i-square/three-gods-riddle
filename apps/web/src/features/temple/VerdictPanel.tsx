import type { CSSProperties } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GOD_IDS, ROLES } from '@three-gods/oracle'
import type { GodId, Role } from '@three-gods/shared'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { GodBadge } from '@/components/ui/GodBadge'
import { RoleSigil } from '@/components/ui/Sigil'
import { isCompleteVerdict, useGameStore } from '@/state/gameStore'
import { ROLE_COLORS } from '@/three/palette'

type Picks = Partial<Record<GodId, Role>>

/** 最终判决：为三位神各指派一个身份。同一种身份不能给两位神，所以界面上一旦被占用就变灰。 */
export function VerdictPanel() {
  const { t } = useTranslation()
  const submitVerdict = useGameStore((state) => state.submitVerdict)
  const leaveVerdict = useGameStore((state) => state.leaveVerdict)
  const busy = useGameStore((state) => state.busy)
  const [picks, setPicks] = useState<Picks>({})

  const toggle = (god: GodId, role: Role): void => {
    setPicks((current) => {
      const next = { ...current }
      if (next[god] === role) {
        delete next[god]
      } else {
        next[god] = role
      }
      return next
    })
  }

  const ownerOf = (role: Role): GodId | undefined => GOD_IDS.find((god) => picks[god] === role)

  return (
    <Modal title={t('game.verdictTitle')} onClose={leaveVerdict} width="lg">
      <p className="mb-5 text-sm text-bone-dim">{t('game.verdictDesc')}</p>

      <div className="space-y-2">
        {GOD_IDS.map((god) => (
          <div
            key={god}
            className="grid grid-cols-[44px_repeat(3,1fr)] items-center gap-2 sm:gap-3"
          >
            <GodBadge god={god} className="justify-self-center" />
            {ROLES.map((role) => {
              const selected = picks[god] === role
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={selected}
                  disabled={!selected && ownerOf(role) !== undefined}
                  onClick={() => toggle(god, role)}
                  className="choice justify-center"
                  style={{ '--choice-color': ROLE_COLORS[role] } as CSSProperties}
                >
                  <RoleSigil role={role} size={18} />
                  <span className="text-xs sm:text-sm">{t(`roles.${role}`)}</span>
                </button>
              )
            })}
          </div>
        ))}
      </div>

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={leaveVerdict}>
          {t('game.verdictClose')}
        </Button>
        <Button
          variant="primary"
          loading={busy}
          disabled={!isCompleteVerdict(picks)}
          onClick={() => {
            if (isCompleteVerdict(picks)) {
              void submitVerdict(picks)
            }
          }}
        >
          {t('game.verdictSubmit')}
        </Button>
      </div>
    </Modal>
  )
}
