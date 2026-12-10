import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'
import type { FinishedGameDetail } from '@three-gods/shared'
import { outcomeLabel, Transcript, TruthBoard } from '@/features/replay'
import { Button } from '@/components/ui/Button'
import { BackLink, PageFrame } from '@/components/ui/PageFrame'
import { Spinner } from '@/components/ui/Spinner'
import { api } from '@/lib/api'
import { describeError } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { useSceneStore } from '@/three/sceneStore'

/** 取回之后的三种结局。还在路上（或地址不合法）不算在内，由渲染时推导。 */
type Loaded =
  | { status: 'failed'; error: unknown }
  | { status: 'active' }
  | { status: 'ready'; game: FinishedGameDetail }

/** 单局复盘：真相、玩家的判决，以及每一问的逐步推演。 */
export function ReplayPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const id = Number(useParams().id)
  const invalid = !Number.isInteger(id) || id <= 0
  // 带上 id：地址栏换了另一局时，旧数据要立刻作废，而不是先闪一下上一局
  const [loaded, setLoaded] = useState<{ id: number; value: Loaded } | null>(null)
  const current = !invalid && loaded?.id === id ? loaded.value : null

  useEffect(() => {
    if (invalid) {
      return
    }
    const scene = useSceneStore.getState()
    let cancelled = false
    api
      .gameDetail(id)
      .then((game) => {
        if (cancelled) {
          return
        }
        if (game.status === 'active') {
          setLoaded({ id, value: { status: 'active' } })
          return
        }
        // 身后的神殿换上这一局的真身颜色，配合「重看神谕」
        scene.setTruth(game.identities)
        scene.setMode('reveal')
        setLoaded({ id, value: { status: 'ready', game } })
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoaded({ id, value: { status: 'failed', error } })
        }
      })
    return () => {
      cancelled = true
      scene.setTruth(null)
      scene.setMode('idle')
    }
  }, [id, invalid])

  const game = current?.status === 'ready' ? current.game : null

  return (
    <PageFrame
      kicker={game ? t('history.mode', { max: game.maxQuestions }) : t('common.tagline')}
      title={game ? t(outcomeLabel(game)) : t('replay.title')}
      action={<BackLink to="/history">{t('replay.back')}</BackLink>}
    >
      {!invalid && current === null && (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      )}

      {(invalid || current?.status === 'failed') && (
        <div
          className="panel flex flex-wrap items-center gap-4 px-6 py-5 text-bone-dim"
          role="alert"
        >
          <span>
            {invalid
              ? t('errors.gameNotFound')
              : describeError(current?.status === 'failed' ? current.error : null)}
          </span>
          <Button className="ml-auto" onClick={() => void navigate('/history')}>
            {t('replay.back')}
          </Button>
        </div>
      )}

      {current?.status === 'active' && (
        <div className="panel flex flex-wrap items-center gap-4 px-6 py-5 text-bone-dim">
          <span>{t('history.status.active')}</span>
          <Button variant="primary" className="ml-auto" onClick={() => void navigate('/')}>
            {t('history.resume')}
          </Button>
        </div>
      )}

      {game && (
        <div className="grid gap-6">
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mist">
            <span>{formatDateTime(game.finishedAt ?? game.createdAt)}</span>
            <span>#{game.id}</span>
            <span>
              {t('history.questions')} {game.questionsUsed}/{game.maxQuestions}
            </span>
            <span>
              {game.hintsUsed > 0
                ? t('history.hints', { used: game.hintsUsed })
                : t('history.noHints')}
            </span>
          </p>

          <section className="panel panel-ornate p-5 sm:p-6">
            <h2 className="title-display mb-4 text-xl">{t('game.truthTitle')}</h2>
            <TruthBoard
              identities={game.identities}
              language={game.language}
              verdict={game.verdict}
            />
          </section>

          <section>
            <h2 className="title-display mb-3 text-xl">{t('game.transcriptTitle')}</h2>
            <Transcript game={game} />
          </section>
        </div>
      )}
    </PageFrame>
  )
}
