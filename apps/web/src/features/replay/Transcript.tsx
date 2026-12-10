import { Volume2 } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import {
  causeOf,
  describeReading,
  explain,
  type ExplainLine,
  type Locale,
  type World,
} from '@three-gods/oracle'
import type { FinishedGameDetail, MoveWithReading, Word } from '@three-gods/shared'
import { GodBadge } from '@/components/ui/GodBadge'
import { currentLocale } from '@/i18n'
import { cx } from '@/lib/cx'
import { GOD_COLORS } from '@/three/palette'
import { useSceneStore } from '@/three/sceneStore'

interface TranscriptProps {
  game: FinishedGameDetail
}

/**
 * 一局已结束对局的逐步推演：每一问神明如何理解、为何吐出那个词。
 * 解析在客户端用与神谕相同的内核现算，所以这里展示的理由永远和神当时的行为一致。
 */
export function Transcript({ game }: TranscriptProps) {
  const { t } = useTranslation()

  if (game.moves.length === 0) {
    return <p className="py-8 text-center text-sm text-bone-dim">{t('game.transcriptEmpty')}</p>
  }

  const world: World = { roles: game.identities, yesWord: game.language.yes }
  const locale = currentLocale()

  return (
    <>
      <p className="mb-3 text-xs text-mist">{t('game.replayHint')}</p>
      <ol className="space-y-3">
        {game.moves.map((move) => (
          <MoveCard key={move.seq} move={move} world={world} locale={locale} />
        ))}
      </ol>
    </>
  )
}

interface MoveCardProps {
  move: MoveWithReading
  world: World
  locale: Locale
}

function MoveCard({ move, world, locale }: MoveCardProps) {
  const { t } = useTranslation()
  const god = move.god
  const word: Word | null = move.answer === 'silence' ? null : move.answer
  const prop = move.reading

  // 有回答却没有解析，只可能来自旧版神殿留下的记录
  const legacy = word !== null && prop === null
  const lines: ExplainLine[] = buildLines(move, word, world, locale)

  return (
    <li className="border border-line bg-ink-950/50 p-4 sm:p-5">
      <header className="grid grid-cols-[auto_1fr_auto] items-start gap-3">
        <GodBadge god={god} />
        <div className="min-w-0">
          <p className="kicker mb-1">
            {t('game.stepOf', { seq: move.seq })} · {t('game.logTo', { god: t(`gods.${god}`) })}
          </p>
          <p className="font-serif text-[15px] leading-relaxed text-bone">{move.question}</p>
        </div>
        {word ? (
          <button
            type="button"
            onClick={() => useSceneStore.getState().emitSpeak(god, word)}
            className="group flex items-center gap-2.5"
            aria-label={t('game.replayLine')}
            title={t('game.replayLine')}
          >
            <Volume2
              className="size-4 text-mist transition-colors group-hover:text-gold"
              aria-hidden="true"
            />
            <span
              className="log-entry__word"
              style={{ '--god-color': GOD_COLORS[god] } as CSSProperties}
            >
              {word.toUpperCase()}
            </span>
          </button>
        ) : (
          <span className="log-entry__word text-sm text-bone-dim">{t('game.silence')}</span>
        )}
      </header>

      <div className="mt-3 space-y-1 border-t border-line pt-3">
        {legacy && <p className="text-sm text-mist">{t('replay.legacy')}</p>}
        {move.answer === 'silence' && move.reason && (
          <p className="text-sm text-mist">{t(`game.reason.${move.reason}`)}</p>
        )}
        {lines.length > 0 && (
          <ol>
            {lines.map((line, index) => (
              <li
                key={index}
                className={cx(
                  'trace-step',
                  line.kind === 'reading' && 'text-bone',
                  line.kind === 'conclusion' && 'trace-step--conclusion',
                )}
              >
                {line.text}
              </li>
            ))}
          </ol>
        )}
      </div>
    </li>
  )
}

/** 这一步的推演：有回答给出完整过程，只有解读（沉默的提问）就只给第一行。 */
function buildLines(
  move: MoveWithReading,
  word: Word | null,
  world: World,
  locale: Locale,
): ExplainLine[] {
  const prop = move.reading
  if (prop === null) {
    return []
  }
  if (word === null) {
    return [{ kind: 'reading', text: describeReading(prop, locale, move.god) }]
  }
  return explain(
    prop,
    world,
    move.god,
    { kind: 'answer', word, cause: causeOf(prop, world, move.god) },
    locale,
  )
}
