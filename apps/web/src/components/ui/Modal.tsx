import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cx } from '@/lib/cx'

interface ModalProps {
  title?: ReactNode
  kicker?: ReactNode
  /** 点击遮罩或按 Esc 是否关闭；默认可以。 */
  dismissable?: boolean
  onClose: () => void
  width?: 'sm' | 'md' | 'lg'
  className?: string
  children: ReactNode
}

/** 居中的对话框：磨砂遮罩 + 带饰角的面板。焦点进入后不会被 Tab 到背后。 */
export function Modal({
  title,
  kicker,
  dismissable = true,
  onClose,
  width = 'md',
  className,
  children,
}: ModalProps) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const { t } = useTranslation()

  useEffect(() => {
    if (!dismissable) {
      return
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dismissable, onClose])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const first = panel.current?.querySelector<HTMLElement>(
      '[data-autofocus], input, button:not(:disabled)',
    )
    first?.focus({ preventScroll: true })
    return () => previous?.focus?.({ preventScroll: true })
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink-950/70 p-4 backdrop-blur-[6px] animate-fade-up"
      onPointerDown={(event) => {
        if (dismissable && event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cx(
          'panel panel-ornate w-full p-6 sm:p-8',
          width === 'sm' && 'max-w-md',
          width === 'md' && 'max-w-xl',
          width === 'lg' && 'max-w-3xl',
          className,
        )}
      >
        {(title || dismissable) && (
          <header className="mb-5 flex items-start justify-between gap-6">
            <div>
              {kicker && <p className="kicker mb-2">{kicker}</p>}
              {title && (
                <h2 id={titleId} className="title-display text-2xl sm:text-[28px]">
                  {title}
                </h2>
              )}
            </div>
            {dismissable && (
              <button
                type="button"
                className="icon-btn -mr-2 -mt-2"
                onClick={onClose}
                aria-label={t('common.close')}
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            )}
          </header>
        )}
        {children}
      </div>
    </div>
  )
}
