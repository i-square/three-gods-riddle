import type { Role } from '@three-gods/shared'

/**
 * 身份徽记。三种身份各有一个几何符号，颜色由父级通过 `currentColor` 给定：
 * 对局中使用神的标识色，揭晓后才换成身份色。
 */

interface SigilProps {
  size?: number
  className?: string
}

const BASE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round' as const,
}

export function TrueSigil({ size = 20, className }: SigilProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      {...BASE}
    >
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <line
          key={deg}
          x1={12 + Math.cos((deg * Math.PI) / 180) * 7}
          y1={12 + Math.sin((deg * Math.PI) / 180) * 7}
          x2={12 + Math.cos((deg * Math.PI) / 180) * 10.4}
          y2={12 + Math.sin((deg * Math.PI) / 180) * 10.4}
        />
      ))}
    </svg>
  )
}

export function FalseSigil({ size = 20, className }: SigilProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      {...BASE}
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="3.6" />
      <line x1="5.2" y1="18.8" x2="18.8" y2="5.2" />
    </svg>
  )
}

export function RandomSigil({ size = 20, className }: SigilProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      {...BASE}
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="8.4" cy="15.6" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="15.6" cy="8.4" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

const SIGILS = { True: TrueSigil, False: FalseSigil, Random: RandomSigil } as const

export function RoleSigil({ role, size, className }: SigilProps & { role: Role }) {
  const Sigil = SIGILS[role]
  return <Sigil size={size} className={className} />
}

/** 品牌印记：环中三点，三位神各居其一。 */
export function BrandMark({ size = 40, className }: SigilProps) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="32" cy="32" r="27" />
        <circle cx="32" cy="32" r="19.5" strokeWidth="0.9" strokeDasharray="3.4 3.4" />
      </g>
      <g fill="currentColor">
        <circle cx="32" cy="18.6" r="4.6" />
        <circle cx="20.4" cy="38.6" r="4.6" />
        <circle cx="43.6" cy="38.6" r="4.6" />
      </g>
    </svg>
  )
}
