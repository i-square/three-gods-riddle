import { GOD_IDS, ROLES, type Role } from '@three-gods/oracle'
import type {
  FinishedGameDetail,
  GameView,
  GodId,
  MaxQuestions,
  RolesMap,
  SilenceReason,
  Word,
} from '@three-gods/shared'
import { HINT_LEVELS } from '@three-gods/shared'
import { create } from 'zustand'
import { audio } from '@/audio/engine'
import { api } from '@/lib/api'
import { describeError } from '@/lib/errors'
import { newAskId } from '@/lib/random'
import { useSceneStore } from '@/three/sceneStore'
import { useUiStore } from './uiStore'

/**
 * 一局参询的状态机。
 *
 *   lobby ──start──▶ intro ──▶ deliberate ⇄ compose ──ask──▶ awaiting ──▶ deliberate
 *                                     │                                      │
 *                                     └────────────▶ verdict ──submit──▶ reveal
 */

export type Phase = 'lobby' | 'intro' | 'deliberate' | 'compose' | 'awaiting' | 'verdict' | 'reveal'

export interface AnswerMoment {
  god: GodId
  word: Word | 'silence'
  reason?: SilenceReason
  seq: number
  /** 每次回答唯一的序号，驱动"神明开口"的动画重新播放。 */
  key: number
}

/** 终局后取回的完整对局：真相、玩家的判决、每一问的解析。失败时保留重试所需的信息。 */
export type RevealDetail =
  | { gameId: number; state: 'loading' }
  | { gameId: number; state: 'failed' }
  | { gameId: number; state: 'ready'; game: FinishedGameDetail }

interface GameState {
  phase: Phase
  /** 进行中的对局；不在对局里（前庭、终局）时为 null。 */
  game: GameView | null
  /** 镜头正对着的那位神。 */
  focus: GodId | null
  maxQuestions: MaxQuestions
  /** 神明刚刚吐出的那个词，正在播放浮现动画。 */
  moment: AnswerMoment | null
  detail: RevealDetail | null
  /** 需要向玩家说明的一句话（已按当前语言翻译）。 */
  notice: string | null
  busy: boolean

  /** 退出登录时调用：清空一切，避免下一位登录的用户看到上一位的对局。 */
  reset(): void
  /** 启动或登录后调用：取回进行中的对局。 */
  load(): Promise<void>
  start(maxQuestions?: MaxQuestions): Promise<void>
  /** 回到进行中的对局：已经问过问题就直接进场，否则重放开场。 */
  resume(): void
  enterDeliberation(): void
  focusGod(god: GodId): void
  unfocus(): void
  ask(question: string): Promise<void>
  /** "神明开口"动画播放完毕后调用。 */
  clearMoment(): void
  openVerdict(): void
  leaveVerdict(): void
  submitVerdict(verdict: RolesMap): Promise<void>
  /** 终局后取回完整对局。失败时记录下来供界面重试，不向外抛出。 */
  loadDetail(gameId: number): Promise<void>
  /** 返回新解锁的启示等级；无法解锁时返回 null。 */
  takeHint(): Promise<number | null>
  returnToLobby(): Promise<void>
  clearNotice(): void
}

/** 无论语言服务快慢，每一次提问至少「沉思」这么久。 */
const MIN_PONDER_MS = 1700

let momentKey = 0

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export const useGameStore = create<GameState>()((set, get) => {
  const scene = () => useSceneStore.getState()

  return {
    phase: 'lobby',
    game: null,
    focus: null,
    maxQuestions: 3,
    moment: null,
    detail: null,
    notice: null,
    busy: false,

    reset: () => {
      set({
        phase: 'lobby',
        game: null,
        focus: null,
        moment: null,
        detail: null,
        notice: null,
        busy: false,
      })
      scene().setFocus(null)
      scene().setCharge(null)
      scene().setTruth(null)
      scene().setMode('idle')
    },

    load: async () => {
      set({ busy: true, notice: null })
      try {
        const game = await api.activeGame()
        // 进行中的对局带着它自己的问数；刷新页面后默认值可能已经不同
        set({
          game,
          phase: 'lobby',
          focus: null,
          moment: null,
          detail: null,
          maxQuestions: game?.maxQuestions ?? get().maxQuestions,
        })
        scene().setFocus(null)
        scene().setTruth(null)
        scene().setMode('idle')
      } catch (error) {
        set({ notice: describeError(error) })
      } finally {
        set({ busy: false })
      }
    },

    start: async (maxQuestions = get().maxQuestions) => {
      set({ busy: true, notice: null, maxQuestions })
      try {
        const game = await api.startGame(maxQuestions)
        set({ game, phase: 'intro', focus: null, moment: null, detail: null })
        scene().setFocus(null)
        scene().setTruth(null)
        scene().setMode('intro')
      } catch (error) {
        set({ notice: describeError(error) })
      } finally {
        set({ busy: false })
      }
    },

    resume: () => {
      const { game, phase } = get()
      if (!game || phase !== 'lobby') {
        return
      }
      const resumed = game.questionsUsed > 0 || game.moves.length > 0
      set({ phase: resumed ? 'deliberate' : 'intro', focus: null, moment: null, notice: null })
      scene().setMode(resumed ? 'play' : 'intro')
    },

    enterDeliberation: () => {
      if (get().phase !== 'intro') {
        return
      }
      set({ phase: 'deliberate' })
      scene().setMode('play')
    },

    focusGod: (god) => {
      const { phase, focus, game } = get()
      if (
        !game ||
        (phase !== 'deliberate' && phase !== 'compose') ||
        (phase === 'compose' && focus === god)
      ) {
        return
      }
      set({ phase: 'compose', focus: god, notice: null })
      scene().setFocus(god)
      audio.focus(god)
    },

    unfocus: () => {
      const { phase, focus } = get()
      if (focus === null || (phase !== 'compose' && phase !== 'deliberate')) {
        return
      }
      set({ phase: 'deliberate', focus: null })
      scene().setFocus(null)
      audio.unfocus()
    },

    ask: async (question) => {
      const { game, focus, phase } = get()
      const text = question.trim()
      if (!game || !focus || phase !== 'compose' || !text) {
        return
      }
      const god: GodId = focus
      set({ phase: 'awaiting', busy: true, notice: null })
      scene().setCharge(god)
      audio.chargeStart(god)
      try {
        // 无论语言服务是 3 毫秒（命中缓存）还是 3 秒（真实推理），都至少沉思这么久：
        // 一来节奏稳定，二来玩家无法从等待时长里读出任何信息
        const [reply] = await Promise.all([
          api.ask(game.id, { god, question: text, askId: newAskId() }),
          pause(MIN_PONDER_MS),
        ])
        const current = get()
        if (!current.game || current.game.id !== game.id) {
          return // 期间玩家已经离开了这局
        }
        // 幂等回放时序号不会前进，此时不应重复追加
        const moves =
          reply.move.seq <= current.game.moves.length
            ? current.game.moves
            : [...current.game.moves, reply.move]
        set({
          game: { ...current.game, moves, questionsUsed: reply.questionsUsed },
          moment: {
            god,
            word: reply.move.answer,
            reason: reply.move.reason,
            seq: reply.move.seq,
            key: (momentKey += 1),
          },
          // 镜头继续对着这位神，直到那个词消散；操作条已经切回"选择神明"
          phase: 'deliberate',
        })
        scene().emitSpeak(god, reply.move.answer)
        if (reply.move.answer === 'silence') {
          audio.silence()
        } else {
          audio.speak(god, reply.move.answer)
        }
      } catch (error) {
        set({ phase: 'compose', notice: describeError(error) })
      } finally {
        scene().setCharge(null)
        audio.chargeStop()
        set({ busy: false })
      }
    },

    clearMoment: () => {
      const { phase, focus, moment } = get()
      set({ moment: null })
      // 词消散后镜头退回全景。但如果玩家此时已经走向另一位神，就不该打断
      if (phase === 'deliberate' && focus !== null && focus === moment?.god) {
        set({ focus: null })
        scene().setFocus(null)
      }
    },

    openVerdict: () => {
      if (get().phase !== 'deliberate' || !get().game) {
        return
      }
      useUiStore.getState().closePanel()
      set({ phase: 'verdict', focus: null, moment: null, notice: null })
      scene().setFocus(null)
      audio.ui()
    },

    leaveVerdict: () => {
      if (get().phase !== 'verdict') {
        return
      }
      set({ phase: 'deliberate' })
    },

    submitVerdict: async (verdict) => {
      const { game, phase } = get()
      if (!game || phase !== 'verdict') {
        return
      }
      set({ busy: true, notice: null })
      try {
        const result = await api.verdict(game.id, verdict)
        set({
          phase: 'reveal',
          game: null,
          moment: null,
          focus: null,
          detail: { gameId: game.id, state: 'loading' },
        })
        scene().setFocus(null)
        scene().setMode('reveal')
        audio.finale(result.won)
        await get().loadDetail(game.id)
      } catch (error) {
        set({ notice: describeError(error) })
      } finally {
        set({ busy: false })
      }
    },

    loadDetail: async (gameId) => {
      if (get().phase !== 'reveal') {
        return
      }
      set({ detail: { gameId, state: 'loading' } })
      try {
        const game = await api.gameDetail(gameId)
        if (get().phase !== 'reveal' || get().detail?.gameId !== gameId) {
          return // 玩家已经离开了这一局的复盘
        }
        if (game.status === 'active') {
          // 刚判决完不可能仍在进行；真发生了也按"取不到"处理
          set({ detail: { gameId, state: 'failed' } })
          return
        }
        set({ detail: { gameId, state: 'ready', game } })
        scene().setTruth(game.identities)
      } catch (error) {
        if (get().detail?.gameId === gameId) {
          set({ detail: { gameId, state: 'failed' }, notice: describeError(error) })
        }
      }
    },

    takeHint: async () => {
      const { game } = get()
      const gameId = game?.id
      if (!gameId) {
        return null
      }
      const level = game.hintsUsed + 1
      if (level > HINT_LEVELS) {
        return null
      }
      try {
        const result = await api.hint(gameId, level)
        const current = get().game
        if (current && current.id === gameId) {
          set({ game: { ...current, hintsUsed: result.hintsUsed } })
        }
        return result.level
      } catch (error) {
        set({ notice: describeError(error) })
        return null
      }
    },

    returnToLobby: async () => {
      set({ phase: 'lobby', focus: null, moment: null, detail: null, notice: null })
      scene().setFocus(null)
      scene().setTruth(null)
      scene().setMode('idle')
      await get().load()
    },

    clearNotice: () => set({ notice: null }),
  }
})

/** 判断一份判决是否把三种身份各用了一次。 */
export function isCompleteVerdict(verdict: Partial<Record<GodId, Role>>): verdict is RolesMap {
  if (GOD_IDS.some((god) => !verdict[god])) {
    return false
  }
  return new Set(GOD_IDS.map((god) => verdict[god])).size === ROLES.length
}
