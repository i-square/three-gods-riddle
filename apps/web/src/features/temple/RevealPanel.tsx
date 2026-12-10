import { AudioLines, RotateCcw, Scale, ScrollText } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FinishedGameDetail } from '@three-gods/shared'
import { outcomeLabel, Transcript, TruthBoard } from '@/features/replay'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { cx } from '@/lib/cx'
import { useGameStore, type RevealDetail } from '@/state/gameStore'

type View = 'result' | 'transcript'

/**
 * 终局面板：贴在画面底部，三位神已在身后换上真身颜色。
 * 在「三神真身」与「推演回顾」之间切换，神像始终可见——所以每一问都能就地"重看神谕"。
 */
export function RevealPanel() {
  const { t } = useTranslation()
  const detail = useGameStore((state) => state.detail)
  const start = useGameStore((state) => state.start)
  const returnToLobby = useGameStore((state) => state.returnToLobby)
  const busy = useGameStore((state) => state.busy)
  const [view, setView] = useState<View>('result')
  const game = detail?.state === 'ready' ? detail.game : null

  return (
    <section className="pointer-events-auto fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-4 sm:pb-6">
      <div className="panel panel-ornate flex w-full max-w-3xl flex-col animate-fade-up">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 pt-5 sm:px-6">
          <div className="mr-auto">
            <p className="kicker mb-1">{t('game.revealKicker')}</p>
            <h1 className="title-display text-2xl sm:text-[28px]">
              {game ? t(outcomeLabel(game)) : t('game.truthTitle')}
            </h1>
          </div>
          <div className="flex gap-1" role="tablist">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={cx(
                  'inline-flex items-center gap-2 border px-3 py-2 transition-colors',
                  view === id
                    ? 'border-gold/60 bg-gold/10 text-gold-bright'
                    : 'border-line text-mist hover:text-bone',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span className="font-display text-xs tracking-[0.18em]">{t(label)}</span>
              </button>
            ))}
          </div>
        </header>

        <div className="max-h-[44vh] overflow-y-auto px-5 py-4 sm:px-6">
          {game ? (
            view === 'transcript' ? (
              <Transcript game={game} />
            ) : (
              <ResultView game={game} />
            )
          ) : (
            <Pending detail={detail} />
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line px-5 py-4 sm:px-6">
          <p className="text-xs text-mist">{game ? summaryLine(game, t) : ''}</p>
          <div className="ml-auto flex gap-2">
            <Button
              variant="ghost"
              icon={<RotateCcw className="size-4" aria-hidden="true" />}
              onClick={() => void returnToLobby()}
            >
              {t('game.returnLobby')}
            </Button>
            <Button
              variant="primary"
              loading={busy}
              icon={<AudioLines className="size-4" aria-hidden="true" />}
              onClick={() => void start()}
            >
              {t('game.again')}
            </Button>
          </div>
        </footer>
      </div>
    </section>
  )
}

const TABS: ReadonlyArray<{
  id: View
  label: 'game.truthTitle' | 'game.transcriptTitle'
  icon: LucideIcon
}> = [
  { id: 'result', label: 'game.truthTitle', icon: Scale },
  { id: 'transcript', label: 'game.transcriptTitle', icon: ScrollText },
]

function ResultView({ game }: { game: FinishedGameDetail }) {
  const { t } = useTranslation()
  const won = game.status === 'won'
  return (
    <>
      <p className="mb-4 text-sm leading-relaxed text-bone-dim">
        {t(won ? 'game.revealVictoryLine' : 'game.revealDefeatLine')}
      </p>
      <TruthBoard identities={game.identities} language={game.language} verdict={game.verdict} />
    </>
  )
}

/** 详情还没取回时给出等待提示；取失败了则给出重试。 */
function Pending({ detail }: { detail: RevealDetail | null }) {
  const { t } = useTranslation()
  const loadDetail = useGameStore((state) => state.loadDetail)

  if (detail?.state === 'failed') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3 py-8 text-sm text-bone-dim">
        <span>{t('common.loadFailed')}</span>
        <Button onClick={() => void loadDetail(detail.gameId)}>{t('common.retry')}</Button>
      </div>
    )
  }
  return (
    <div className="grid place-items-center py-10">
      <Spinner />
    </div>
  )
}

function summaryLine(game: FinishedGameDetail, t: TFunction<'translation'>): string {
  const hints =
    game.hintsUsed > 0 ? t('game.hintsUsedLabel', { used: game.hintsUsed }) : t('game.flawless')
  return `${t('game.questionsUsedLine', { used: game.questionsUsed })} · ${hints}`
}
