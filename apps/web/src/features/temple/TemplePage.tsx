import { useEffect } from 'react'
import { useGameStore, type Phase } from '@/state/gameStore'
import { useHistoryStore } from '@/state/historyStore'
import { toast } from '@/state/toastStore'
import { useUiStore } from '@/state/uiStore'
import { useSceneStore, type SceneMode } from '@/three/sceneStore'
import { GodLabels } from './GodLabels'
import { IntroVeil } from './IntroVeil'
import { LobbyCard } from './LobbyCard'
import { PlayHud } from './PlayHud'
import { RevealPanel } from './RevealPanel'
import { VerdictPanel } from './VerdictPanel'

/** 每个阶段对应的场景氛围。 */
const SCENE_MODE: Record<Phase, SceneMode> = {
  lobby: 'idle',
  intro: 'intro',
  deliberate: 'play',
  compose: 'play',
  awaiting: 'play',
  verdict: 'play',
  reveal: 'reveal',
}

/**
 * 神殿主页：3D 场景在身后（见 Backdrop），这里只叠上名牌和当前阶段的界面。
 * 本页不铺任何拦截指针的容器——点到空白处就是点到神殿里。
 */
export function TemplePage() {
  const phase = useGameStore((state) => state.phase)
  const notice = useGameStore((state) => state.notice)
  const clearNotice = useGameStore((state) => state.clearNotice)

  // 进入神殿：取回进行中的对局，并让场景与当前局面同步（从别的页面回来时镜头已被复位）
  useEffect(() => {
    const game = useGameStore.getState()
    const scene = useSceneStore.getState()
    scene.setMode(SCENE_MODE[game.phase])
    scene.setFocus(game.phase === 'compose' ? game.focus : null)
    scene.setTruth(game.detail?.state === 'ready' ? game.detail.game.identities : null)
    if (game.phase === 'lobby') {
      void game.load()
    }
    if (!useUiStore.getState().rulesSeen) {
      useUiStore.getState().openPanel('rules')
    }
  }, [])

  // 对局结束会改变战绩：回到前庭时刷新一次
  useEffect(() => {
    if (phase === 'lobby') {
      void useHistoryStore.getState().load()
    }
  }, [phase])

  // 状态机只产出"一句话说明"，展示方式统一交给提示条
  useEffect(() => {
    if (notice) {
      toast.error(notice)
      clearNotice()
    }
  }, [notice, clearNotice])

  return (
    <>
      <GodLabels />
      {phase === 'lobby' && <LobbyCard />}
      {phase === 'intro' && <IntroVeil />}
      {(phase === 'deliberate' || phase === 'compose' || phase === 'awaiting') && <PlayHud />}
      {phase === 'verdict' && <VerdictPanel />}
      {phase === 'reveal' && <RevealPanel />}
    </>
  )
}
