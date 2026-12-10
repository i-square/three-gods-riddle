import { useTranslation } from 'react-i18next'
import { cx } from '@/lib/cx'

/** 等待中的转动印记。 */
export function Spinner({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={cx('sigil-ring size-10 animate-spin text-gold', className)} role="status">
      <span className="size-1.5 rotate-45 bg-gold" aria-hidden="true" />
      <span className="sr-only">{t('common.loading')}</span>
    </span>
  )
}
