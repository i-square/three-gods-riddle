import { Check, GraduationCap, Lightbulb, LogOut, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { GOD_IDS, ROLES } from '@three-gods/oracle'
import type { GodId, Role } from '@three-gods/shared'
import { audio } from '@/audio/engine'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { RoleSigil } from '@/components/ui/Sigil'
import { ChangePasswordForm } from '@/features/auth/ChangePasswordForm'
import { cx } from '@/lib/cx'
import { readJson, writeJson } from '@/lib/storage'
import { useAuthStore } from '@/state/authStore'
import { useGameStore } from '@/state/gameStore'
import { useUiStore } from '@/state/uiStore'
import { GodBadge } from '@/components/ui/GodBadge'
import { OracleLog } from './OracleLog'

/** 从右侧滑入的面板；同一时间只开一个。 */
function SidePanel({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <aside className="side-panel panel panel-ornate p-6" role="dialog" aria-label={title}>
      <header className="mb-5 flex items-start justify-between gap-4">
        <h2 className="title-display text-xl">{title}</h2>
        <button type="button" className="icon-btn -mr-2 -mt-2" onClick={onClose} aria-label={title}>
          <X className="size-5" aria-hidden="true" />
        </button>
      </header>
      {children}
    </aside>
  )
}

// ─── 神殿法则 ───────────────────────────────────────────────────────────────

const ROMAN = ['I', 'II', 'III', 'IV', 'V']

function RulesModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  useEffect(() => useUiStore.getState().markRulesSeen(), [])

  return (
    <Modal title={t('rules.title')} kicker={t('common.tagline')} onClose={onClose}>
      <ol className="space-y-4">
        {t('rules.steps', { returnObjects: true }).map((step, index) => (
          <li
            key={step}
            className="grid grid-cols-[34px_1fr] gap-3 text-sm leading-relaxed text-bone-dim"
          >
            <span className="numeral pt-0.5 text-lg text-gold">{ROMAN[index]}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className="inline-flex items-center gap-2 text-sm text-mist underline-offset-4 transition-colors hover:text-gold hover:underline"
          onClick={() => {
            onClose()
            navigate('/learn')
          }}
        >
          <GraduationCap className="size-4" aria-hidden="true" />
          {t('rules.learn')}
        </button>
        <Button variant="primary" onClick={onClose} data-autofocus>
          {t('common.ok')}
        </Button>
      </div>
    </Modal>
  )
}

// ─── 推断笔记 ───────────────────────────────────────────────────────────────

/** 空白 → 可能是 → 排除，点一下换一种标记。 */
type Mark = 'blank' | 'suspect' | 'exclude'

interface Notes {
  roles: Record<GodId, Partial<Record<Role, Mark>>>
  jaMeans: 'unknown' | 'yes' | 'no'
}

const NEXT_MARK: Record<Mark, Mark> = { blank: 'suspect', suspect: 'exclude', exclude: 'blank' }

function NotesPanel() {
  const { t } = useTranslation()
  const gameId = useGameStore((state) => state.game?.id)
  const key = `three-gods:notes:${gameId ?? 'none'}`
  const [notes, setNotes] = useState<Notes>(() => ({
    roles: { A: {}, B: {}, C: {} },
    jaMeans: 'unknown',
    ...readJson<Partial<Notes>>(key, {}),
  }))
  useEffect(() => writeJson(key, notes), [key, notes])

  const cycle = (god: GodId, role: Role): void => {
    audio.ui()
    setNotes((current) => ({
      ...current,
      roles: {
        ...current.roles,
        [god]: { ...current.roles[god], [role]: NEXT_MARK[current.roles[god]?.[role] ?? 'blank'] },
      },
    }))
  }
  const pickLanguage = (value: 'yes' | 'no'): void => {
    audio.ui()
    setNotes((current) => ({ ...current, jaMeans: current.jaMeans === value ? 'unknown' : value }))
  }

  return (
    <div className="space-y-6">
      <p className="text-sm leading-relaxed text-bone-dim">{t('notes.desc')}</p>

      <div className="grid grid-cols-[auto_repeat(3,1fr)] gap-1.5">
        <span aria-hidden="true" />
        {ROLES.map((role) => (
          <span
            key={role}
            className="flex justify-center pb-1 text-gold"
            title={t(`roles.${role}`)}
          >
            <RoleSigil role={role} size={18} />
          </span>
        ))}
        {GOD_IDS.map((god) => (
          <div key={god} className="contents">
            <span className="flex items-center pr-3">
              <GodBadge god={god} />
            </span>
            {ROLES.map((role) => {
              const mark = notes.roles[god]?.[role] ?? 'blank'
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => cycle(god, role)}
                  aria-label={`${t(`gods.${god}`)} · ${t(`roles.${role}`)} · ${t(`notes.${mark === 'blank' ? 'clear' : mark}`)}`}
                  className={cx(
                    'grid h-11 place-items-center border transition-colors',
                    mark === 'blank' && 'border-transparent hover:border-gold/40 hover:bg-gold/5',
                    mark === 'suspect' && 'border-gold/70 bg-gold/15 text-gold-bright',
                    mark === 'exclude' && 'border-false/50 bg-false/10 text-false',
                  )}
                >
                  {mark === 'suspect' ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : mark === 'exclude' ? (
                    <X className="size-4" aria-hidden="true" />
                  ) : (
                    <span className="text-mist/40" aria-hidden="true">
                      ·
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </div>

      <div>
        <p className="field-label mb-2">{t('notes.languageTitle')}</p>
        <div className="flex gap-2">
          {(['yes', 'no'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => pickLanguage(value)}
              aria-pressed={notes.jaMeans === value}
              className={cx(
                'font-display flex-1 border px-3 py-2 text-xs font-semibold tracking-[0.2em] transition-colors',
                notes.jaMeans === value
                  ? 'border-gold bg-gold/15 text-gold-bright'
                  : 'border-line text-mist hover:text-bone',
              )}
            >
              Ja = {t(`notes.${value}`)}
            </button>
          ))}
        </div>
      </div>

      <Button
        variant="ghost"
        className="w-full"
        onClick={() => setNotes({ roles: { A: {}, B: {}, C: {} }, jaMeans: 'unknown' })}
      >
        {t('notes.clearAll')}
      </Button>
    </div>
  )
}

// ─── 启示 ───────────────────────────────────────────────────────────────────

function HintPanel() {
  const { t } = useTranslation()
  const hintsUsed = useGameStore((state) => state.game?.hintsUsed ?? 0)
  const phase = useGameStore((state) => state.phase)
  const [justUnlocked, setJustUnlocked] = useState<number | null>(null)
  const hints = t('game.hints', { returnObjects: true })
  const canUnlock = phase === 'deliberate' || phase === 'compose' || phase === 'verdict'

  const unlock = async (): Promise<void> => {
    const level = await useGameStore.getState().takeHint()
    if (level !== null) {
      setJustUnlocked(level)
      audio.focus('B')
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-bone-dim">{t('game.hintIntro')}</p>
      <ol className="space-y-5">
        {hints.map((text, index) => {
          const level = index + 1
          const unlocked = level <= hintsUsed
          const next = level === hintsUsed + 1
          return (
            <li
              key={level}
              className={cx(
                'border-l-2 py-1 pl-4 transition-opacity',
                unlocked ? 'border-gold' : 'border-gold/20',
                !unlocked && !next && 'opacity-50',
                justUnlocked === level && 'animate-pulse-gold',
              )}
            >
              <p className="kicker mb-2">
                {t('game.hintTitle')} · {level}
              </p>
              {unlocked ? (
                <p className="text-sm leading-relaxed text-bone">{text}</p>
              ) : next ? (
                <Button
                  variant="default"
                  icon={<Lightbulb className="size-4" aria-hidden="true" />}
                  onClick={() => void unlock()}
                  disabled={!canUnlock}
                >
                  {t('game.hintReveal', { level })}
                </Button>
              ) : (
                <p className="text-sm text-mist">{t('game.hintLocked')}</p>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

// ─── 账号 ───────────────────────────────────────────────────────────────────

function AccountPanel() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  if (!user) {
    return null
  }
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="kicker pt-1">{t('auth.username')}</dt>
        <dd className="font-display text-lg tracking-[0.2em] text-bone">{user.id}</dd>
        <dt className="kicker pt-1">{t('history.date')}</dt>
        <dd className="pt-0.5 text-bone-dim">{new Date(user.createdAt).toLocaleDateString()}</dd>
      </dl>
      <div className="divider" aria-hidden="true">
        <span className="divider-diamond" />
      </div>
      <ChangePasswordForm compact />
      <Button
        variant="danger"
        className="w-full"
        icon={<LogOut className="size-4" aria-hidden="true" />}
        onClick={() => {
          useGameStore.getState().reset()
          useAuthStore.getState().signOut()
        }}
      >
        {t('auth.logout')}
      </Button>
    </div>
  )
}

export function SidePanels() {
  const { t } = useTranslation()
  const panel = useUiStore((state) => state.panel)
  const close = useUiStore((state) => state.closePanel)

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  return (
    <>
      {panel === 'rules' && <RulesModal onClose={close} />}
      {panel === 'log' && (
        <SidePanel title={t('game.logTitle')} onClose={close}>
          <OracleLog />
        </SidePanel>
      )}
      {panel === 'notes' && (
        <SidePanel title={t('notes.title')} onClose={close}>
          <NotesPanel />
        </SidePanel>
      )}
      {panel === 'hint' && (
        <SidePanel title={t('game.hintTitle')} onClose={close}>
          <HintPanel />
        </SidePanel>
      )}
      {panel === 'account' && (
        <SidePanel title={t('auth.account')} onClose={close}>
          <AccountPanel />
        </SidePanel>
      )}
    </>
  )
}
