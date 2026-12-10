import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_QUESTIONS_OPTIONS, type MaxQuestions } from '@three-gods/shared'
import { Button } from '@/components/ui/Button'
import { formatRate } from '@/lib/format'
import { useConfirm } from '@/lib/useConfirm'
import { useGameStore } from '@/state/gameStore'
import { useHistoryStore } from '@/state/historyStore'

/** 前庭：一局参询的起点。贴在画面底部正中，三位神在上方完整可见。 */
export function LobbyCard() {
  const { t } = useTranslation()
  const game = useGameStore((state) => state.game)
  const start = useGameStore((state) => state.start)
  const resume = useGameStore((state) => state.resume)
  const busy = useGameStore((state) => state.busy)
  const fallbackMode = useGameStore((state) => state.maxQuestions)
  const stats = useHistoryStore((state) => state.stats)
  // 没选过就跟随后续要开始的那一局：有进行中的对局用它的问数，否则用上次的选择
  const [picked, setPicked] = useState<MaxQuestions | null>(null)
  const mode = picked ?? game?.maxQuestions ?? fallbackMode
  const [confirming, armConfirm, disarmConfirm] = useConfirm()

  const begin = (): void => {
    disarmConfirm()
    void start(mode)
  }

  return (
    <section className="pointer-events-auto fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-4 sm:pb-8">
      <div className="panel panel-ornate w-full max-w-xl p-5 animate-fade-up sm:p-6">
        <p className="kicker mb-2">{t('game.lobbyKicker')}</p>
        <h1 className="title-display text-2xl sm:text-[28px]">{t('game.lobbyTitle')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-bone-dim">
          {t('game.lobbyDesc', { total: mode })}
        </p>

        <div className="mt-5">
          <p className="field-label mb-2">{t('game.modeKicker')}</p>
          <div className="grid grid-cols-2 gap-2">
            {MAX_QUESTIONS_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => setPicked(option)}
                className="choice flex-col items-start gap-1"
              >
                <span className="font-display text-sm font-semibold tracking-[0.14em] text-bone">
                  {t(option === 3 ? 'game.mode3' : 'game.mode5')}
                </span>
                <span className="text-xs leading-relaxed">
                  {t(option === 3 ? 'game.mode3Desc' : 'game.mode5Desc')}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          {game ? (
            <>
              <Button
                variant="primary"
                onClick={resume}
                icon={<ChevronRight className="size-4" aria-hidden="true" />}
              >
                {t('game.continue')}
                <span className="numeral border-l border-ink-950/30 pl-3 tracking-normal text-ink-950/70">
                  {t('game.resumeLine', { used: game.questionsUsed, max: game.maxQuestions })}
                </span>
              </Button>
              <Button
                variant={confirming ? 'danger' : 'ghost'}
                loading={busy}
                onClick={() => {
                  if (confirming) {
                    begin()
                  } else {
                    armConfirm()
                  }
                }}
              >
                {confirming ? t('game.abandonConfirm') : t('game.abandonAndStart')}
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              loading={busy}
              onClick={begin}
              icon={<ChevronRight className="size-4" aria-hidden="true" />}
            >
              {t('game.begin')}
            </Button>
          )}

          {stats && stats.games > 0 && (
            <p className="text-xs text-mist sm:ml-auto">
              {t('game.statsLine', {
                games: stats.games,
                wins: stats.wins,
                rate: formatRate(stats.winRate),
              })}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
