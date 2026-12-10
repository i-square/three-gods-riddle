import { useTranslation } from 'react-i18next'
import { ShieldCheck } from 'lucide-react'
import type { AdminUser } from '@three-gods/shared'
import { Button } from '@/components/ui/Button'
import { cx } from '@/lib/cx'
import { formatDate, formatRate } from '@/lib/format'
import { useConfirm } from '@/lib/useConfirm'
import { useAdminStore } from '@/state/adminStore'
import { useAuthStore } from '@/state/authStore'
import { toast } from '@/state/toastStore'

/** 用户表：一眼看清谁在玩、战绩如何；可以停用或恢复账号。 */
export function UsersPanel() {
  const { t } = useTranslation()
  const users = useAdminStore((state) => state.users)
  if (!users || users.length === 0) {
    return <p className="text-sm text-bone-dim">{t('history.empty')}</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead>
          <tr className="field-label border-b border-line">
            <th className="pb-2 font-medium">{t('auth.username')}</th>
            <th className="pb-2 font-medium">{t('admin.createdAt')}</th>
            <th className="pb-2 text-right font-medium">{t('history.games')}</th>
            <th className="pb-2 text-right font-medium">{t('admin.winRate')}</th>
            <th className="pb-2 font-medium">{t('admin.status')}</th>
            <th className="pb-2" aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <UserRow key={user.id} user={user} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function UserRow({ user }: { user: AdminUser }) {
  const { t } = useTranslation()
  const me = useAuthStore((state) => state.user?.id)
  const setDisabled = useAdminStore((state) => state.setDisabled)
  const [confirming, armConfirm, disarmConfirm] = useConfirm()

  // root 与当前登录的管理员受服务端保护，界面上也不给误点的机会
  const locked = user.id === 'root' || user.id === me

  const toggle = async (): Promise<void> => {
    if (user.isDisabled) {
      if (await setDisabled(user.id, false)) {
        toast.success(t('admin.enableDone'))
      }
      return
    }
    if (!confirming) {
      armConfirm()
      return
    }
    disarmConfirm()
    if (await setDisabled(user.id, true)) {
      toast.success(t('admin.disableDone'))
    }
  }

  return (
    <tr className="border-b border-line transition-colors last:border-0 hover:bg-gold/5">
      <td className="py-3">
        <span className="flex items-center gap-2">
          <span
            className={cx(
              'font-display tracking-[0.12em]',
              user.isDisabled ? 'text-mist' : 'text-bone',
            )}
          >
            {user.id}
          </span>
          {user.isAdmin && (
            <ShieldCheck className="size-4 text-gold" aria-label={t('admin.title')} />
          )}
          {user.id === me && <span className="text-xs text-mist">{t('admin.you')}</span>}
        </span>
      </td>
      <td className="py-3 text-bone-dim">{formatDate(user.createdAt)}</td>
      <td className="numeral py-3 text-right text-bone-dim">{user.games}</td>
      <td className="numeral py-3 text-right text-bone-dim">{formatRate(user.winRate)}</td>
      <td className="py-3">
        <span className={cx('tag', user.isDisabled ? 'text-false' : 'text-god-b')}>
          {t(user.isDisabled ? 'admin.disabled' : 'admin.enabled')}
        </span>
      </td>
      <td className="py-3 text-right">
        {!locked && (
          <Button
            variant={confirming ? 'danger' : 'ghost'}
            className="min-h-9 px-3"
            onClick={() => void toggle()}
          >
            {confirming
              ? t('admin.disableConfirm')
              : t(user.isDisabled ? 'admin.enable' : 'admin.disable')}
          </Button>
        )}
      </td>
    </tr>
  )
}
