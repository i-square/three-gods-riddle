import type { CSSProperties, ReactNode } from 'react'
import type { GodId, Role } from '@three-gods/shared'
import { cx } from '@/lib/cx'
import { GOD_COLORS, ROLE_COLORS } from '@/three/palette'

/** 神的菱形名牌：对局中是神的标识色，揭晓后换成身份色。 */
export function GodBadge({
  god,
  role,
  className,
}: {
  god: GodId
  role?: Role
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-grid size-[26px] place-items-center rotate-45 border bg-ink-950/80 transition-colors',
        className,
      )}
      style={
        {
          '--god-color': role ? ROLE_COLORS[role] : GOD_COLORS[god],
          color: 'var(--god-color)',
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <span className="-rotate-45 font-display text-[12px] font-semibold">{god}</span>
    </span>
  )
}

/** 带颜色的一小段文字（神名或回答词），颜色跟随 `--god-color`。 */
export function Tinted({
  god,
  role,
  className,
  children,
}: {
  god: GodId
  role?: Role
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={className}
      style={
        {
          '--god-color': role ? ROLE_COLORS[role] : GOD_COLORS[god],
          color: 'var(--god-color)',
        } as CSSProperties
      }
    >
      {children}
    </span>
  )
}
