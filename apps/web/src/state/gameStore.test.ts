import type { AskResponse, FinishedGameDetail, GameView, VerdictResponse } from '@three-gods/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '@/lib/api'
import { useSceneStore } from '@/three/sceneStore'
import { isCompleteVerdict, useGameStore } from './gameStore'

vi.mock('@/audio/engine', () => ({
  audio: {
    focus: vi.fn(),
    unfocus: vi.fn(),
    chargeStart: vi.fn(),
    chargeStop: vi.fn(),
    speak: vi.fn(),
    silence: vi.fn(),
    finale: vi.fn(),
    ui: vi.fn(),
  },
}))

vi.mock('@/lib/api', () => ({
  // 模块里其余代码会用 instanceof 判断这个类型，所以替身也得是一个真正的类
  ApiError: class ApiError extends Error {
    status: number
    code: string | undefined
    constructor(status: number, message: string, code?: string) {
      super(message)
      this.status = status
      this.code = code
    }
  },
  api: {
    activeGame: vi.fn(),
    startGame: vi.fn(),
    ask: vi.fn(),
    verdict: vi.fn(),
    gameDetail: vi.fn(),
    hint: vi.fn(),
  },
}))

const IDENTITIES = { A: 'True', B: 'False', C: 'Random' } as const

const view = (overrides: Partial<GameView> = {}): GameView => ({
  id: 7,
  status: 'active',
  maxQuestions: 3,
  questionsUsed: 0,
  hintsUsed: 0,
  moves: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const reply = (
  seq: number,
  god: 'A' | 'B' | 'C',
  answer: 'ja' | 'da' | 'silence',
): AskResponse => ({
  move: { seq, god, question: '问题', answer, consumed: answer !== 'silence' },
  questionsUsed: seq,
})

/** 神明开口时那个词最短的停留时间。 */
const MIN_PONDER_MS = 1700

const store = () => useGameStore.getState()
const scene = () => useSceneStore.getState()

/** 进入"正在对局、还没选神"的状态。 */
function enterPlay(overrides: Partial<GameView> = {}): void {
  useGameStore.setState({
    phase: 'deliberate',
    game: view(overrides),
    focus: null,
    moment: null,
    detail: null,
  })
}

describe('判决是否完整', () => {
  it('三种身份各用一次才算完整', () => {
    expect(isCompleteVerdict({ A: 'True', B: 'False', C: 'Random' })).toBe(true)
    expect(isCompleteVerdict({ A: 'True', B: 'True', C: 'Random' })).toBe(false)
    expect(isCompleteVerdict({ A: 'True', B: 'False' })).toBe(false)
    expect(isCompleteVerdict({})).toBe(false)
  })
})

describe('一局参询的状态机', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    store().reset()
    vi.mocked(api.ask).mockReset()
    vi.mocked(api.verdict).mockReset()
    vi.mocked(api.gameDetail).mockReset()
    vi.mocked(api.activeGame).mockReset()
  })

  it('取回对局：没有进行中的对局就停在前庭；有的话沿用它的问数', async () => {
    vi.mocked(api.activeGame).mockResolvedValueOnce(view({ maxQuestions: 5 }))
    await store().load()
    expect(store().phase).toBe('lobby')
    expect(store().game?.maxQuestions).toBe(5)
    expect(store().maxQuestions).toBe(5)

    vi.mocked(api.activeGame).mockResolvedValueOnce(null)
    await store().load()
    expect(store().game).toBeNull()
  })

  it('继续对局：问过问题的直接进场，没问过的重放开场', async () => {
    vi.mocked(api.activeGame).mockResolvedValue(
      view({ moves: [reply(1, 'A', 'ja').move], questionsUsed: 1 }),
    )
    await store().load()
    store().resume()
    expect(store().phase).toBe('deliberate')
    expect(scene().mode).toBe('play')
  })

  it('没有对局时走不到任何一位神跟前', () => {
    store().focusGod('A')
    expect(store().phase).toBe('lobby')
    expect(store().focus).toBeNull()
  })

  it('走近与退开：阶段与镜头焦点始终一致', () => {
    enterPlay()
    store().focusGod('B')
    expect(store().phase).toBe('compose')
    expect(store().focus).toBe('B')
    expect(scene().focus).toBe('B')

    store().focusGod('B')
    expect(store().phase).toBe('compose')

    store().focusGod('C')
    expect(store().focus).toBe('C')

    store().unfocus()
    expect(store().phase).toBe('deliberate')
    expect(store().focus).toBeNull()
    expect(scene().focus).toBeNull()

    store().unfocus()
    expect(store().phase).toBe('deliberate')
  })

  it('提问：沉思期间镜头与蓄力都对着这位神；回答到达后记下一问、让祂开口、回到选择态', async () => {
    enterPlay()
    vi.mocked(api.ask).mockResolvedValue(reply(1, 'B', 'da'))

    store().focusGod('B')
    const asking = store().ask('  如果我问你「A 是随机之神吗」，你会回答 Ja 吗？  ')
    expect(api.ask).toHaveBeenCalledWith(7, {
      god: 'B',
      question: '如果我问你「A 是随机之神吗」，你会回答 Ja 吗？',
      askId: expect.any(String),
    })
    expect(store().phase).toBe('awaiting')
    expect(scene().charge).toBe('B')

    await vi.advanceTimersByTimeAsync(MIN_PONDER_MS)
    await asking

    expect(store().phase).toBe('deliberate')
    expect(store().game?.moves).toHaveLength(1)
    expect(store().game?.questionsUsed).toBe(1)
    expect(store().moment).toMatchObject({ god: 'B', word: 'da', seq: 1 })
    expect(scene().speak).toMatchObject({ god: 'B', word: 'da' })
    expect(scene().charge).toBeNull()
    // 回答刚落下时镜头还对着祂，等那个词消散
    expect(scene().focus).toBe('B')
  })

  it('无论语言服务多快，每一次提问至少沉思这么久——等待的时长里读不出任何信息', async () => {
    enterPlay()
    vi.mocked(api.ask).mockResolvedValue(reply(1, 'A', 'ja'))

    store().focusGod('A')
    const asking = store().ask('问题')
    await vi.advanceTimersByTimeAsync(MIN_PONDER_MS - 1)
    expect(store().phase).toBe('awaiting')

    await vi.advanceTimersByTimeAsync(1)
    await asking
    expect(store().phase).toBe('deliberate')
  })

  it('提问失败：回到输入态，仍站在同一位神跟前，并给出说明', async () => {
    enterPlay()
    vi.mocked(api.ask).mockRejectedValue(new ApiError(502, 'HTTP 502', 'internal'))

    store().focusGod('C')
    const asking = store().ask('问题')
    await vi.advanceTimersByTimeAsync(MIN_PONDER_MS)
    await asking

    expect(store().phase).toBe('compose')
    expect(store().focus).toBe('C')
    expect(store().game?.moves).toHaveLength(0)
    expect(store().notice).toBe('发生错误，请重试')
    expect(scene().charge).toBeNull()
  })

  it('那个词消散后镜头退回全景；但玩家若已经走向另一位神，就不该被打断', async () => {
    enterPlay()
    vi.mocked(api.ask).mockResolvedValue(reply(1, 'B', 'ja'))
    store().focusGod('B')
    const asking = store().ask('问题')
    await vi.advanceTimersByTimeAsync(MIN_PONDER_MS)
    await asking

    store().focusGod('A')
    store().clearMoment()
    expect(store().moment).toBeNull()
    expect(store().focus).toBe('A')
    expect(store().phase).toBe('compose')
    expect(scene().focus).toBe('A')

    store().unfocus()
    store().clearMoment()
    expect(store().focus).toBeNull()
    expect(scene().focus).toBeNull()
  })

  it('宣判之后进入揭晓并取回完整对局；取不到就记下来，好在界面上重试', async () => {
    useGameStore.setState({ phase: 'verdict', game: view({ status: 'active' }), detail: null })
    const verdict: VerdictResponse = {
      won: true,
      identities: IDENTITIES,
      language: { yes: 'ja', no: 'da' },
      verdict: IDENTITIES,
      questionsUsed: 0,
    }
    vi.mocked(api.verdict).mockResolvedValue(verdict)
    vi.mocked(api.gameDetail).mockRejectedValueOnce(new ApiError(502, 'HTTP 502', 'internal'))

    await store().submitVerdict(IDENTITIES)
    expect(store().phase).toBe('reveal')
    expect(store().game).toBeNull()
    expect(scene().mode).toBe('reveal')
    expect(store().detail).toEqual({ gameId: 7, state: 'failed' })

    const detail: FinishedGameDetail = {
      ...view(),
      status: 'won',
      finishedAt: '2026-01-01T00:10:00.000Z',
      identities: IDENTITIES,
      language: { yes: 'ja', no: 'da' },
      verdict: IDENTITIES,
      moves: [],
    }
    vi.mocked(api.gameDetail).mockResolvedValue(detail)
    await store().loadDetail(7)
    expect(store().detail).toEqual({ gameId: 7, state: 'ready', game: detail })
    expect(scene().truth).toEqual(IDENTITIES)
  })

  it('启示只能在有对局时、逐级地取', async () => {
    expect(await store().takeHint()).toBeNull()

    enterPlay({ hintsUsed: 1 })
    vi.mocked(api.hint).mockResolvedValue({ level: 2, hintsUsed: 2 })
    expect(await store().takeHint()).toBe(2)
    expect(store().game?.hintsUsed).toBe(2)
  })

  it('回到前庭清空一切，包括镜头前的真相', async () => {
    enterPlay()
    store().focusGod('A')
    scene().setTruth(IDENTITIES)
    vi.mocked(api.activeGame).mockResolvedValue(null)

    await store().returnToLobby()
    expect(store().phase).toBe('lobby')
    expect(store().game).toBeNull()
    expect(store().focus).toBeNull()
    expect(scene().truth).toBeNull()
    expect(scene().mode).toBe('idle')
  })
})
