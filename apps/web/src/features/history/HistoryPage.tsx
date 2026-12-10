import { ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import type { GameStatus, HistoryItem } from '@three-gods/shared'
import { Button } from '@/components/ui/Button'
import { BackLink, PageFrame } from '@/components/ui/PageFrame'
import { Spinner } from '@/components/ui/Spinner'
import { cx } from '@/lib/cx'
import { formatDateTime, formatRate } from '@/lib/format'
import { useHistoryStore } from '@/state/historyStore'

/** 战绩与参询录。 */
export function HistoryPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const items = useHistoryStore((state) => state.items)
  const stats = useHistoryStore((state) => state.stats)
  const error = useHistoryStore((state) => state.error)
  const loadedOnce = useHistoryStore((state) => state.loaded)
  const load = useHistoryStore((state) => state.load)

  useEffect(() => {
    if (!useHistoryStore.getState().loaded) {
      void load()
    }
  }, [load])

  return (
    <PageFrame
      kicker={t('common.tagline')}
      title={t('history.title')}
      action={<BackLink to="/">{t('common.temple')}</BackLink>}
    >
      {stats && stats.games > 0 && (
        <section
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          aria-label={t('history.statsTitle')}
        >
          <Tile label={t('history.games')} value={stats.games} />
          <Tile
            label={t('history.wins')}
            value={stats.wins}
            note={t('history.winRate') + ' ' + formatRate(stats.winRate)}
            accent
          />
          <Tile
            label={t('history.streak')}
            value={stats.currentStreak}
            note={`${t('history.bestStreak')} ${stats.bestStreak}`}
          />
          <Tile label={t('history.flawless')} value={stats.flawlessWins} />
        </section>
      )}

      {error && (
        <div
          className="panel mt-4 flex flex-wrap items-center gap-3 px-5 py-4 text-sm text-bone-dim"
          role="alert"
        >
          <span>
            {t('common.loadFailed')} · {error}
          </span>
          <Button onClick={() => void load()}>{t('common.retry')}</Button>
        </div>
      )}

      {!loadedOnce && !error && (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      )}

      {loadedOnce && !error && items.length === 0 && (
        <section className="panel panel-ornate p-8 text-center">
          <p className="text-bone-dim">{t('history.empty')}</p>
          <Button variant="primary" className="mt-5" onClick={() => navigate('/')}>
            {t('common.temple')}
          </Button>
        </section>
      )}

      {items.length > 0 && (
        <ol className="mt-4 space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() =>
                  void navigate(item.status === 'active' ? '/' : `/history/${item.id}`)
                }
                className="panel flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left transition-colors hover:border-gold/60"
              >
                <StatusTag status={item.status} />
                <span className="numeral text-xs text-mist">#{item.id}</span>
                <span className="text-sm text-bone-dim">
                  {formatDateTime(item.finishedAt ?? item.createdAt)}
                </span>
                <span className="tag">{t('history.mode', { max: item.maxQuestions })}</span>
                <span className="numeral text-sm text-bone-dim">
                  {t('history.questions')} {item.questionsUsed}/{item.maxQuestions}
                </span>
                <span className="text-xs text-mist">
                  {item.hintsUsed > 0
                    ? t('history.hints', { used: item.hintsUsed })
                    : t('history.noHints')}
                </span>
                <span className="ml-auto inline-flex items-center gap-1 font-display text-xs tracking-[0.2em] text-gold">
                  {item.status === 'active' ? t('history.resume') : t('history.view')}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </PageFrame>
  )
}

const STATUS_TONE: Record<GameStatus, string> = {
  active: 'border-gold/50 text-gold',
  won: 'border-god-b/50 text-god-b',
  lost: 'border-false/50 text-false',
  abandoned: 'border-line text-mist',
}

function StatusTag({ status }: { status: HistoryItem['status'] }) {
  const { t } = useTranslation()
  return <span className={cx('tag', STATUS_TONE[status])}>{t(`history.status.${status}`)}</span>
}

function Tile({
  label,
  value,
  note,
  accent = false,
}: {
  label: string
  value: number | string
  note?: string
  accent?: boolean
}) {
  return (
    <div className="stat">
      <span className="field-label">{label}</span>
      <span className={cx('stat__value', accent && 'stat__value--accent')}>{value}</span>
      {note && <span className="text-xs text-mist">{note}</span>}
    </div>
  )
}
