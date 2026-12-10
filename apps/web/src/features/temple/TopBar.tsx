import {
  CircleUser,
  GraduationCap,
  History,
  Lightbulb,
  MessagesSquare,
  NotebookPen,
  ScrollText,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { audio } from '@/audio/engine'
import { IconButton } from '@/components/ui/Button'
import { BrandMark } from '@/components/ui/Sigil'
import { changeLocale, currentLocale } from '@/i18n'
import { useAuthStore } from '@/state/authStore'
import { useGameStore } from '@/state/gameStore'
import { useUiStore } from '@/state/uiStore'

/** 顶栏：只放图标，悬停有文字提示。神殿是主角，导航不该抢戏。 */
export function TopBar() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const isAdmin = useAuthStore((state) => state.user?.isAdmin ?? false)
  const panel = useUiStore((state) => state.panel)
  const togglePanel = useUiStore((state) => state.togglePanel)
  const sound = useUiStore((state) => state.sound)
  const setSound = useUiStore((state) => state.setSound)
  const inTemple = location.pathname === '/'
  const phase = useGameStore((state) => state.phase)
  const inRound = inTemple && phase !== 'lobby'

  const go = (path: string): void => {
    audio.ui()
    useUiStore.getState().closePanel()
    navigate(path)
  }

  return (
    <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between gap-3 px-3 sm:px-5">
      <button
        type="button"
        onClick={() => go('/')}
        className="flex items-center gap-3 rounded-sm px-2 py-1 text-left transition-opacity hover:opacity-85"
        aria-label={t('common.appName')}
      >
        <BrandMark size={30} className="text-gold" />
        <span className="hidden sm:block">
          <span className="font-display block text-[15px] font-semibold leading-tight tracking-[0.3em] text-bone">
            {t('common.appName')}
          </span>
          <span className="kicker block leading-none">{t('common.appNameLatin')}</span>
        </span>
      </button>

      <nav className="flex items-center gap-0.5 sm:gap-1" aria-label={t('common.nav')}>
        <IconButton
          label={t('history.title')}
          icon={<History className="size-[18px]" aria-hidden="true" />}
          active={location.pathname.startsWith('/history')}
          onClick={() => go('/history')}
        />
        <IconButton
          label={t('learn.title')}
          icon={<GraduationCap className="size-[18px]" aria-hidden="true" />}
          active={location.pathname === '/learn'}
          onClick={() => go('/learn')}
        />
        {isAdmin && (
          <IconButton
            label={t('admin.title')}
            icon={<Shield className="size-[18px]" aria-hidden="true" />}
            active={location.pathname === '/admin'}
            onClick={() => go('/admin')}
          />
        )}

        <span className="mx-1 hidden h-5 w-px bg-gold/30 sm:block" aria-hidden="true" />

        {inRound && (
          <>
            <IconButton
              label={t('game.logTitle')}
              icon={<MessagesSquare className="size-[18px]" aria-hidden="true" />}
              active={panel === 'log'}
              onClick={() => {
                audio.ui()
                togglePanel('log')
              }}
            />
            <IconButton
              label={t('notes.title')}
              icon={<NotebookPen className="size-[18px]" aria-hidden="true" />}
              active={panel === 'notes'}
              onClick={() => {
                audio.ui()
                togglePanel('notes')
              }}
            />
            <IconButton
              label={t('game.hintButton')}
              icon={<Lightbulb className="size-[18px]" aria-hidden="true" />}
              active={panel === 'hint'}
              onClick={() => {
                audio.ui()
                togglePanel('hint')
              }}
            />
          </>
        )}
        <IconButton
          label={t('rules.title')}
          icon={<ScrollText className="size-[18px]" aria-hidden="true" />}
          active={panel === 'rules'}
          onClick={() => {
            audio.ui()
            togglePanel('rules')
          }}
        />
        <IconButton
          label={sound ? t('common.soundOff') : t('common.soundOn')}
          icon={
            sound ? (
              <Volume2 className="size-[18px]" aria-hidden="true" />
            ) : (
              <VolumeX className="size-[18px]" aria-hidden="true" />
            )
          }
          onClick={() => {
            setSound(!sound)
            audio.ui()
          }}
        />
        <IconButton
          label={t('common.switchLanguage')}
          icon={
            <span className="font-display text-xs font-semibold tracking-widest">
              {currentLocale() === 'zh' ? 'EN' : '中'}
            </span>
          }
          onClick={() => {
            audio.ui()
            changeLocale(currentLocale() === 'zh' ? 'en' : 'zh')
          }}
        />
        <span className="mx-1 hidden h-5 w-px bg-gold/30 sm:block" aria-hidden="true" />
        <IconButton
          label={t('auth.account')}
          icon={<CircleUser className="size-[18px]" aria-hidden="true" />}
          active={panel === 'account'}
          onClick={() => {
            audio.ui()
            togglePanel('account')
          }}
        />
      </nav>
    </header>
  )
}
