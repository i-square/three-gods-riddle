import { useCallback, useEffect, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { GOD_IDS } from '@three-gods/oracle'
import type { GodId, Role, Word } from '@three-gods/shared'
import { RoleSigil } from '@/components/ui/Sigil'
import { cx } from '@/lib/cx'
import { useReducedMotion } from '@/lib/useReducedMotion'
import { useGameStore } from '@/state/gameStore'
import { registerAnchor } from '@/three/anchors'
import { FLAT_POSITIONS, GOD_COLORS, ROLE_COLORS } from '@/three/palette'
import { useSceneStore } from '@/three/sceneStore'

/** 没有动画可看时，那个词静止停留的时长。 */
const STILL_MS = 1900

/**
 * 三尊神像的名牌。位置由 3D 场景每帧投影写入，所以名牌总是"钉"在神身上；
 * 神明开口时浮现的那个词也挂在这里。揭晓后名牌换成真实身份。
 */
export function GodLabels() {
  const phase = useGameStore((state) => state.phase)
  const focus = useGameStore((state) => state.focus)
  const moment = useGameStore((state) => state.moment)
  const truth = useSceneStore((state) => state.truth)
  const addressable = phase === 'deliberate' || phase === 'compose'

  return (
    <>
      {GOD_IDS.map((god) => (
        <GodAnchor
          key={god}
          god={god}
          role={truth?.[god]}
          focus={focus === god}
          addressable={addressable}
          moment={moment?.god === god ? moment : null}
        />
      ))}
    </>
  )
}

interface GodAnchorProps {
  god: GodId
  /** 揭晓后的真实身份；尚未揭晓时为 undefined。 */
  role: Role | undefined
  focus: boolean
  addressable: boolean
  moment: { word: Word | 'silence'; key: number } | null
}

function GodAnchor({ god, role, focus, addressable, moment }: GodAnchorProps) {
  const { t } = useTranslation()
  const flat = useSceneStore((state) => state.flat)
  const focusGod = useGameStore((state) => state.focusGod)
  const clearMoment = useGameStore((state) => state.clearMoment)
  const attach = useCallback((element: HTMLElement | null) => registerAnchor(god, element), [god])
  const name = role ? `${t(`gods.${god}`)} · ${t(`roles.${role}`)}` : t(`gods.${god}`)
  const color = role ? ROLE_COLORS[role] : GOD_COLORS[god]

  return (
    <div
      ref={attach}
      className="god-anchor"
      data-visible={flat ? 'true' : 'false'}
      style={{ '--god-color': color, ...(flat ? flatAnchors(god) : {}) } as CSSProperties}
    >
      {moment && <AnswerWord key={moment.key} word={moment.word} onDone={clearMoment} />}

      <button
        type="button"
        className="god-tag"
        data-focus={focus}
        disabled={!addressable}
        onClick={() => focusGod(god)}
        aria-label={name}
        title={name}
      >
        <span className="god-tag__diamond">
          <span>{god}</span>
        </span>
        {role ? (
          <span className="god-tag__text inline-flex items-center gap-1.5">
            <RoleSigil role={role} size={14} />
            {t(`roles.${role}`)}
          </span>
        ) : (
          <span className="god-tag__text">{t(`gods.${god}`)}</span>
        )}
      </button>
    </div>
  )
}

/** 没有 3D 投影时，名牌与神谕词按百分比停在平面背景里三团光的旁边。 */
function flatAnchors(god: GodId): CSSProperties {
  return {
    '--label-x': `calc(${FLAT_POSITIONS[god]} + 58px)`,
    '--label-y': '54%',
    '--word-x': `calc(${FLAT_POSITIONS[god]} - 52px)`,
    '--word-y': '40%',
  } as CSSProperties
}

/**
 * 神明开口时浮现的那个词。动画播完（或静止停留到点）即自行消失。
 * `key` 每次回答都不同，所以同一个词连着出现两次也会重新播放。
 */
function AnswerWord({ word, onDone }: { word: Word | 'silence'; onDone: () => void }) {
  const reduced = useReducedMotion()

  useEffect(() => {
    if (!reduced) {
      return
    }
    const timer = window.setTimeout(onDone, STILL_MS)
    return () => window.clearTimeout(timer)
  }, [reduced, onDone])

  return (
    <span
      className={cx(
        'answer-word',
        word === 'silence' && 'answer-word--silence',
        reduced && 'answer-word--still',
      )}
      onAnimationEnd={reduced ? undefined : onDone}
      role="status"
    >
      {word === 'silence' ? '· · ·' : word.toUpperCase()}
    </span>
  )
}
