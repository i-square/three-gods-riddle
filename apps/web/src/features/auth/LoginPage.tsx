import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { useState, type SubmitEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { PASSWORD_MIN_LENGTH, USERNAME_PATTERN } from '@three-gods/shared'
import { Button } from '@/components/ui/Button'
import { BrandMark } from '@/components/ui/Sigil'
import { cx } from '@/lib/cx'
import { describeError } from '@/lib/errors'
import { useAuthStore } from '@/state/authStore'
import { useGameStore } from '@/state/gameStore'

type Mode = 'in' | 'up'

/** 登录 / 注册。神殿在身后静静亮着，这是玩家对整个作品的第一眼。 */
export function LoginPage() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const navigate = useNavigate()
  const location = useLocation()
  const [mode, setMode] = useState<Mode>('in')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (user) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />
  }

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    setError(null)
    const name = username.trim()
    if (!name) {
      setError(t('auth.usernameRequired'))
      return
    }
    if (!USERNAME_PATTERN.test(name)) {
      setError(t('auth.usernameInvalid'))
      return
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
      setError(password ? t('auth.passwordTooShort') : t('auth.passwordRequired'))
      return
    }
    setBusy(true)
    try {
      if (mode === 'in') {
        await useAuthStore.getState().signIn({ username: name, password })
      } else {
        await useAuthStore.getState().signUp({ username: name, password })
      }
      useGameStore.getState().reset()
      const from = (location.state as { from?: string } | null)?.from
      navigate(from && from !== '/login' ? from : '/', { replace: true })
    } catch (failure) {
      setError(describeError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="relative z-10 grid min-h-dvh items-center gap-10 px-6 py-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-6 lg:px-[7vw]">
      <section className="hidden lg:block animate-fade-up">
        <div className="sigil-ring mb-10 size-28 text-gold">
          <BrandMark size={64} className="text-gold-bright" />
        </div>
        <p className="kicker mb-4">{t('common.tagline')}</p>
        <h1 className="title-display ink-reveal text-7xl leading-[1.08]">{t('common.appName')}</h1>
        <p className="mt-3 font-display text-sm tracking-[0.5em] text-gold">
          {t('common.appNameLatin')}
        </p>

        <ul className="mt-12 max-w-lg space-y-5">
          {t('auth.introLines', { returnObjects: true }).map((line) => (
            <li
              key={line}
              className="grid grid-cols-[28px_1fr] gap-4 text-[15px] leading-relaxed text-bone-dim"
            >
              <span
                className="mt-3 block h-px bg-gradient-to-r from-gold/80 to-transparent"
                aria-hidden="true"
              />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel panel-ornate mx-auto w-full max-w-[420px] p-7 sm:p-9 animate-fade-up">
        <div className="mb-8 flex lg:justify-center">
          <div className="flex gap-1 border border-line px-1 py-1">
            {(['in', 'up'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab)
                  setError(null)
                }}
                aria-pressed={mode === tab}
                className={cx(
                  'font-display px-5 py-2 text-xs font-semibold tracking-[0.24em] transition-colors',
                  mode === tab ? 'bg-gold text-ink-950' : 'text-mist hover:text-bone',
                )}
              >
                {tab === 'in' ? t('auth.signIn') : t('auth.signUp')}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={submit} className="grid gap-5" noValidate>
          <label className="field">
            <span className="field-label">{t('auth.username')}</span>
            <input
              className="input"
              data-autofocus
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder={t('auth.usernamePlaceholder')}
              autoComplete="username"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={32}
            />
          </label>
          <label className="field">
            <span className="field-label">{t('auth.password')}</span>
            <span className="relative block">
              <input
                className="input pr-12"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={t('auth.passwordPlaceholder')}
                autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
              />
              <button
                type="button"
                className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </button>
            </span>
          </label>

          {error && (
            <p className="text-sm text-false" role="alert">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" loading={busy} className="mt-1 w-full">
            {mode === 'in' ? t('auth.submitIn') : t('auth.submitUp')}
            {!busy && <ArrowRight className="size-4" aria-hidden="true" />}
          </Button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'in' ? 'up' : 'in')
            setError(null)
          }}
          className="mt-6 w-full text-center text-sm text-mist underline-offset-4 transition-colors hover:text-gold hover:underline"
        >
          {mode === 'in' ? t('auth.toRegister') : t('auth.toLogin')}
        </button>
      </section>
    </main>
  )
}
