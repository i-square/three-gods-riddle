import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'
import type { AdminGame } from '@three-gods/shared'
import { BackLink, PageFrame } from '@/components/ui/PageFrame'
import { Spinner } from '@/components/ui/Spinner'
import { cx } from '@/lib/cx'
import { formatDateTime, formatRate } from '@/lib/format'
import { useAdminStore } from '@/state/adminStore'
import { useAuthStore } from '@/state/authStore'
import { LlmPanel } from './LlmPanel'
import { UsersPanel } from './UsersPanel'

/** 管理后台：总览、用户、最近的对局、语言服务。 */
export function AdminPage() {
  const { t } = useTranslation()
  const isAdmin = useAuthStore((state) => state.user?.isAdmin ?? false)
  const error = useAdminStore((state) => state.error)
  const loaded = useAdminStore((state) => state.stats !== null)
  const load = useAdminStore((state) => state.load)

  useEffect(() => {
    if (isAdmin && !useAdminStore.getState().stats) {
      void load()
    }
  }, [isAdmin, load])

  return (
    <PageFrame
      kicker={t('common.appName')}
      title={t('admin.title')}
      action={<BackLink to="/">{t('common.temple')}</BackLink>}
    >
      {!isAdmin ? (
        <p className="panel px-6 py-5 text-bone-dim">{t('admin.forbidden')}</p>
      ) : (
        <div className="grid gap-6">
          {!loaded && !error && (
            <div className="grid place-items-center py-16">
              <Spinner />
            </div>
          )}
          {error && (
            <p className="panel px-6 py-4 text-sm text-false" role="alert">
              {error}
            </p>
          )}
          {loaded && (
            <>
              <Overview />
              <UsersPanel />
              <RecentGames />
            </>
          )}
          <LlmPanel />
        </div>
      )}
    </PageFrame>
  )
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel panel-ornate p-5 sm:p-6">
      <h2 className="title-display mb-4 text-xl">{title}</h2>
      {children}
    </section>
  )
}

function Overview() {
  const { t } = useTranslation()
  const stats = useAdminStore((state) => state.stats)
  if (!stats) {
    return null
  }
  const tiles: ReadonlyArray<[label: string, value: number | string, accent?: boolean]> = [
    [t('admin.users'), stats.users],
    [t('admin.completedGames'), stats.completedGames],
    [t('admin.activeGames'), stats.activeGames],
    [t('admin.wins'), stats.wins, true],
    [t('admin.losses'), stats.losses],
    [t('admin.abandoned'), stats.abandoned],
    [t('admin.winRate'), formatRate(stats.winRate)],
  ]
  return (
    <Panel title={t('admin.statsTitle')}>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {tiles.map(([label, value, accent]) => (
          <div className="stat" key={label}>
            <span className="field-label">{label}</span>
            <span className={cx('stat__value', accent && 'stat__value--accent')}>{value}</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}

function RecentGames() {
  const { t } = useTranslation()
  const games = useAdminStore((state) => state.games)
  const total = useAdminStore((state) => state.totalGames)
  return (
    <Panel title={t('admin.gamesTitle')}>
      {games && games.length > 0 ? (
        <>
          <ol className="divide-y divide-line">
            {games.map((game) => (
              <GameRow key={game.id} game={game} />
            ))}
          </ol>
          <p className="mt-3 text-xs text-mist">{t('admin.totalGames', { total })}</p>
        </>
      ) : (
        <p className="text-sm text-bone-dim">{t('admin.noGames')}</p>
      )}
    </Panel>
  )
}

const STATUS_TONE: Record<AdminGame['status'], string> = {
  active: 'text-gold',
  won: 'text-god-b',
  lost: 'text-false',
  abandoned: 'text-mist',
}

function GameRow({ game }: { game: AdminGame }) {
  const { t } = useTranslation()
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
      <span className="numeral text-xs text-mist">#{game.id}</span>
      <span className="font-display tracking-[0.12em] text-bone">{game.userId}</span>
      <span className={cx('tag', STATUS_TONE[game.status])}>
        {t(`history.status.${game.status}`)}
      </span>
      <span className="text-bone-dim">{formatDateTime(game.finishedAt ?? game.createdAt)}</span>
      <span className="numeral ml-auto text-bone-dim">
        {t('history.questions')} {game.questionsUsed}/{game.maxQuestions}
      </span>
    </li>
  )
}
