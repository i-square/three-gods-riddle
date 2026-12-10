import { Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useState, type SubmitEvent } from 'react'
import type { User } from '@three-gods/shared'
import { api } from '@/lib/api'
import { describeError } from '@/lib/errors'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { PASSWORD_MIN_LENGTH } from '@three-gods/shared'
import { useAuthStore } from '@/state/authStore'
import { toast } from '@/state/toastStore'

interface ChangePasswordFormProps {
  /** 嵌在账号面板里时省去说明段落。 */
  compact?: boolean
  onSuccess?: (user: User) => void
}

export function ChangePasswordForm({ compact = false, onSuccess }: ChangePasswordFormProps) {
  const { t } = useTranslation()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    setError(null)
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setError(t('auth.passwordTooShort'))
      return
    }
    if (newPassword !== confirm) {
      setError(t('auth.passwordMismatch'))
      return
    }
    setBusy(true)
    try {
      const user = await api.changePassword(currentPassword, newPassword)
      useAuthStore.getState().acceptUser(user)
      toast.success(t('auth.changeSuccess'))
      onSuccess?.(user)
    } catch (failure) {
      setError(describeError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      {!compact && <p className="text-sm leading-relaxed text-bone-dim">{t('auth.changeDesc')}</p>}
      <label className="field">
        <span className="field-label">{t('auth.currentPassword')}</span>
        <input
          className="input"
          data-autofocus
          type={show ? 'text' : 'password'}
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      <label className="field">
        <span className="field-label">{t('auth.newPassword')}</span>
        <input
          className="input"
          type={show ? 'text' : 'password'}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          required
        />
      </label>
      <label className="field">
        <span className="field-label">{t('auth.confirmPassword')}</span>
        <input
          className="input"
          type={show ? 'text' : 'password'}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="new-password"
          required
        />
      </label>
      <button
        type="button"
        className="icon-btn justify-self-start -ml-2"
        onClick={() => setShow((value) => !value)}
        aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')}
        aria-pressed={show}
      >
        {show ? (
          <EyeOff className="size-4" aria-hidden="true" />
        ) : (
          <Eye className="size-4" aria-hidden="true" />
        )}
      </button>
      {error && (
        <p className="text-sm text-false" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" loading={busy}>
        {t('auth.changeSubmit')}
      </Button>
    </form>
  )
}

/** 首次用初始密码登录后被拦在这里，改完密码才能继续。 */
export function ChangePasswordGate() {
  const { t } = useTranslation()
  return (
    <div className="relative z-10 grid min-h-dvh place-items-center p-4">
      <Modal
        title={t('auth.changeTitle')}
        kicker={t('auth.account')}
        dismissable={false}
        onClose={() => undefined}
        width="sm"
      >
        <ChangePasswordForm />
      </Modal>
    </div>
  )
}
