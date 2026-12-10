import { beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  AdminGameSchema,
  AdminStatsSchema,
  AdminUserSchema,
  AuthResponseSchema,
  GameDetailSchema,
  GameViewSchema,
  HistoryResponseSchema,
  LlmConfigViewSchema,
  LlmTestResponseSchema,
  ReadySchema,
  UserSchema,
  VerdictResponseSchema,
} from '@three-gods/shared'
import type { Prop } from '@three-gods/oracle'
import { createHarness, TEST_PASSWORD, type Harness } from './harness'

const EMBEDDED: Prop = { says: ['me', 'ja', { role: ['A', 'Random'] }] }
const PARSED = (prop: Prop | null) => ({
  ok: true as const,
  prop,
  source: 'llm' as const,
  cached: false,
})

let h: Harness
let token: string

async function freshUser(name: string): Promise<string> {
  await h.seedUser(name)
  const login = await h.login(name)
  expect(login.status).toBe(200)
  return login.body.token
}

describe('系统探针', () => {
  it('存活探针永远 200；就绪探针确认数据库可写、影子解析可用', async () => {
    h = await createHarness()
    const health = await h.app.request('/api/health')
    expect(health.status).toBe(200)
    const ready = await h.app.request('/api/ready')
    const body = ReadySchema.parse(await ready.json())
    expect(ready.status).toBe(200)
    expect(body.status).toBe('degraded') // 纯 API 模式下没有前端产物
    expect(body.checks.database).toEqual({ status: 'ok', detail: '可读可写' })
    expect(body.checks.llm?.status).toBe('ok')
    h.close()
  })
})

describe('账号', () => {
  it('注册即登录，返回的令牌可以读取个人信息', async () => {
    h = await createHarness()
    const registered = await h.register('Alice')
    expect(registered.status).toBe(200)
    const auth = AuthResponseSchema.parse(registered.body)
    expect(auth.user.id).toBe('Alice')
    expect(auth.user).toMatchObject({ isAdmin: false, mustChangePassword: false })

    const me = await h.app.request('/api/auth/me', {
      headers: { authorization: `Bearer ${auth.token}` },
    })
    expect(UserSchema.parse(await me.json())).toEqual(auth.user)
    h.close()
  })

  it('签发的令牌有效期与配置一致（1h 即 3600 秒），而不是被截成 1 秒', async () => {
    h = await createHarness()
    const { status, body } = await h.register('Vera')
    expect(status).toBe(200)
    const Claims = z.object({ sub: z.string(), iat: z.number(), exp: z.number() })
    const claims = Claims.parse(
      JSON.parse(Buffer.from(body.token.split('.')[1] ?? '', 'base64url').toString()),
    )
    expect(claims.sub).toBe('Vera')
    expect(claims.exp - claims.iat).toBe(3600)
    h.close()
  })

  it('用户名不区分大小写查重，保留名与非法输入被拒绝', async () => {
    h = await createHarness()
    expect((await h.register('Bobby')).status).toBe(200)
    expect(await h.register('bobby')).toMatchObject({ status: 409 })
    expect(await h.register('root')).toMatchObject({ status: 409 })
    expect(await h.register('ROOT')).toMatchObject({ status: 409 })
    expect(await h.register('a b')).toMatchObject({ status: 400 })
    expect(await h.register('x')).toMatchObject({ status: 400 })
    expect(await h.register('okname', 'short')).toMatchObject({ status: 400 })
    h.close()
  })

  it('登录：错误密码 401，且与"用户不存在"的提示一致；用户名大小写不敏感', async () => {
    h = await createHarness()
    await h.seedUser('Casey')
    expect((await h.login('Casey', 'wrong-password')).status).toBe(401)
    expect((await h.login('nobody')).status).toBe(401)
    expect((await h.login('CASEY')).status).toBe(200)
    h.close()
  })

  it('停用账号无法登录；已登录的停用账号立即失效', async () => {
    h = await createHarness()
    await h.seedUser('Disabled', { isDisabled: true })
    expect((await h.login('Disabled')).status).toBe(403)

    await h.seedUser('SoonOff')
    const soonOff = (await h.login('SoonOff')).body.token
    h.db.prepare("UPDATE users SET is_disabled = 1 WHERE id = 'SoonOff'").run()
    const me = await h.app.request('/api/auth/me', {
      headers: { authorization: `Bearer ${soonOff}` },
    })
    expect(me.status).toBe(403)
    h.close()
  })

  it('必须改密的账号（如首次登录的 root）只能访问改密接口', async () => {
    h = await createHarness()
    await h.seedUser('root', { isAdmin: true, mustChangePassword: true })
    const root = (await h.login('root')).body.token
    expect(
      (await h.app.request('/api/auth/me', { headers: { authorization: `Bearer ${root}` } }))
        .status,
    ).toBe(200)
    expect((await h.startGame(root)).status).toBe(403)

    const change = await h.app.request('/api/auth/password', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${root}` },
      body: JSON.stringify({ currentPassword: TEST_PASSWORD, newPassword: 'a-fresh-password-1' }),
    })
    expect(change.status).toBe(200)
    expect((await h.startGame(root)).status).toBe(201)
    h.close()
  })

  it('改密需要正确的当前密码，且不能与原密码相同', async () => {
    h = await createHarness()
    token = await freshUser('Dora')
    const change = (body: Record<string, string>) =>
      h.app.request('/api/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
    expect(
      (await change({ currentPassword: 'nope-nope', newPassword: 'another-pass-123' })).status,
    ).toBe(400)
    expect(
      (await change({ currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD })).status,
    ).toBe(400)
    expect(
      (await change({ currentPassword: TEST_PASSWORD, newPassword: 'another-pass-123' })).status,
    ).toBe(200)
    expect((await h.login('Dora', TEST_PASSWORD)).status).toBe(401)
    expect((await h.login('Dora', 'another-pass-123')).status).toBe(200)
    h.close()
  })

  it('未登录、伪造令牌一律 401；注册可被关闭', async () => {
    h = await createHarness({ registrationOpen: false })
    expect((await h.register('Nobody')).body.error).toBe('当前未开放注册')
    expect((await h.app.request('/api/game/active')).status).toBe(401)
    expect(
      (await h.app.request('/api/game/active', { headers: { authorization: 'Bearer not.a.jwt' } }))
        .status,
    ).toBe(401)
    h.close()
  })
})

describe('对局', () => {
  beforeEach(async () => {
    h = await createHarness()
    await h.seedUser('Player')
    token = (await h.login('Player')).body.token
  })

  it('开局返回不含真相的视图；刷新后可取回进行中的对局', async () => {
    const started = await h.startGame(token)
    expect(started.status).toBe(201)
    const view = GameViewSchema.parse(started.body)
    expect(view).toMatchObject({
      status: 'active',
      maxQuestions: 3,
      questionsUsed: 0,
      hintsUsed: 0,
      moves: [],
    })
    expect(JSON.stringify(view)).not.toMatch(/identities|language|yesWord/)

    const active = await h.app.request('/api/game/active', {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(GameViewSchema.parse(await active.json()).id).toBe(view.id)
    h.close()
  })

  it('提问：神给出 Ja 或 Da，计入次数，解析结果对玩家不可见', async () => {
    h.scriptParser([PARSED(EMBEDDED)])
    const game = (await h.startGame(token)).body
    const reply = await h.ask(token, game.id, 'B', '如果我问你「A 是随机之神吗」，你会回答 Ja 吗？')
    expect(reply.status).toBe(200)
    expect(reply.body.questionsUsed).toBe(1)
    expect(reply.body.move).toMatchObject({ seq: 1, god: 'B', consumed: true })
    expect(['ja', 'da']).toContain(reply.body.move.answer)
    expect(reply.body.move).not.toHaveProperty('reading')
    h.close()
  })

  it('嵌入问法的答案与真理一致：对非随机之神，Ja ⇔ 内层命题为真', async () => {
    for (let round = 0; round < 12; round += 1) {
      h.close()
      h = await createHarness()
      await h.seedUser('Player')
      token = (await h.login('Player')).body.token
      h.scriptParser([PARSED(EMBEDDED)])
      const game = (await h.startGame(token)).body
      const { identities } = h.truth(game.id)
      const nonRandom = (['A', 'B', 'C'] as const).find((god) => identities[god] !== 'Random')
      if (!nonRandom) throw new Error('必然存在非随机之神')
      const reply = await h.ask(
        token,
        game.id,
        nonRandom,
        '如果我问你「A 是随机之神吗」，你会回答 Ja 吗？',
      )
      expect(reply.body.move.answer).toBe(identities.A === 'Random' ? 'ja' : 'da')
    }
    h.close()
  })

  it('换一局后同一个问题照样能问', async () => {
    h.scriptParser([PARSED({ role: ['me', 'True'] }), PARSED({ role: ['me', 'True'] })])
    const first = (await h.startGame(token)).body
    expect((await h.ask(token, first.id, 'A', '你是 True 吗？')).status).toBe(200)
    const second = (await h.startGame(token)).body
    expect((await h.ask(token, second.id, 'A', '你是 True 吗？')).status).toBe(200)
    h.close()
  })

  it('同一局并发提问只放行一个', async () => {
    const game = (await h.startGame(token)).body
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let entered: () => void = () => undefined
    const started = new Promise<void>((resolve) => {
      entered = resolve
    })
    let calls = 0
    h.setParser({
      parse: async () => {
        calls += 1
        entered()
        await gate
        return PARSED({ lit: true })
      },
    })

    const first = h.ask(token, game.id, 'A', '第一问')
    await started // 等第一个问题确实进入了解析阶段
    const second = await h.ask(token, game.id, 'B', '第二问')
    expect(second.status).toBe(409)
    expect(second.body.error).toContain('还在回答')

    release()
    expect((await first).status).toBe(200)
    expect(calls).toBe(1)
    // 结束后锁被释放，可以继续提问
    h.useMockParser()
    expect((await h.ask(token, game.id, 'C', '第三问')).status).toBe(200)
    h.close()
  })

  it('不是是非问题 → 神沉默，不计次数', async () => {
    h.scriptParser([PARSED(null)])
    const game = (await h.startGame(token)).body
    const reply = await h.ask(token, game.id, 'A', '你叫什么名字？')
    expect(reply.body.move).toMatchObject({
      answer: 'silence',
      reason: 'not_yes_no',
      consumed: false,
    })
    expect(reply.body.questionsUsed).toBe(0)
    h.close()
  })

  it('解析失败 → 沉默且不计次数；语言服务不可用 → 不落库，可原样重试', async () => {
    h.scriptParser([
      { ok: false, reason: 'unparseable', detail: 'bad json' },
      { ok: false, reason: 'unavailable', detail: 'timeout' },
      PARSED({ lit: true }),
    ])
    const game = (await h.startGame(token)).body
    const confused = await h.ask(token, game.id, 'A', '某种怪问题')
    expect(confused.body.move).toMatchObject({
      answer: 'silence',
      reason: 'unparseable',
      consumed: false,
    })

    const down = await h.ask(token, game.id, 'A', '1+1 等于 2 吗？', 'retry-me')
    expect(down.body.move).toMatchObject({
      answer: 'silence',
      reason: 'unavailable',
      consumed: false,
    })
    const active = await h.app.request('/api/game/active', {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(GameViewSchema.parse(await active.json()).moves).toHaveLength(1)

    const retried = await h.ask(token, game.id, 'A', '1+1 等于 2 吗？', 'retry-me')
    expect(retried.body.move).toMatchObject({ consumed: true })
    expect(['ja', 'da']).toContain(retried.body.move.answer)
    h.close()
  })

  it('幂等：同一个 askId 重试只回放结果，不重复扣次数', async () => {
    h.scriptParser([PARSED({ lit: true })])
    const game = (await h.startGame(token)).body
    const first = await h.ask(token, game.id, 'A', '1+1=2 吗？', 'same-id-0000')
    const replay = await h.ask(token, game.id, 'A', '1+1=2 吗？', 'same-id-0000')
    expect(replay.body).toEqual(first.body)
    expect(replay.body.questionsUsed).toBe(1)
    h.close()
  })

  it('用完提问次数后拒绝再问，直到提交判决', async () => {
    h.scriptParser(Array.from({ length: 5 }, () => PARSED({ lit: true })))
    const game = (await h.startGame(token, 5)).body
    for (let i = 0; i < 5; i += 1) {
      expect((await h.ask(token, game.id, 'A', `第 ${i} 问`)).status).toBe(200)
    }
    const sixth = await h.ask(token, game.id, 'A', '第六问')
    expect(sixth.status).toBe(409)
    expect(sixth.body.error).toContain('次数已用完')
    h.close()
  })

  it('判决：猜对获胜，猜错失败；重复提交幂等；已结束的对局不能再提问', async () => {
    h.scriptParser([PARSED({ lit: true })])
    const game = (await h.startGame(token)).body
    await h.ask(token, game.id, 'C', '1+1=2 吗？')
    const truth = h.truth(game.id)

    const wrong = { A: truth.identities.A, B: truth.identities.C, C: truth.identities.B }
    const lost = await h.submit(token, game.id, wrong)
    expect(lost.status).toBe(200)
    expect(VerdictResponseSchema.parse(lost.body)).toMatchObject({
      won: false,
      identities: truth.identities,
      language: truth.language,
      questionsUsed: 1,
    })
    expect((await h.submit(token, game.id, wrong)).body).toEqual(lost.body)
    expect((await h.ask(token, game.id, 'A', '还能问吗？')).status).toBe(409)

    const again = (await h.startGame(token)).body
    const won = await h.submit(token, again.id, h.truth(again.id).identities)
    expect(won.body.won).toBe(true)
    h.close()
  })

  it('判决必须是三种身份的排列', async () => {
    const game = (await h.startGame(token)).body
    const res = await h.submit(token, game.id, { A: 'True', B: 'True', C: 'Random' })
    expect(res.status).toBe(400)
    h.close()
  })

  it('提示逐级解锁并记入战绩', async () => {
    const game = (await h.startGame(token)).body
    const skip = await h.app.request(`/api/game/${game.id}/hint`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ level: 3 }),
    })
    expect(skip.status).toBe(409)
    for (const level of [1, 2, 3]) {
      const res = await h.app.request(`/api/game/${game.id}/hint`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ level }),
      })
      expect(await res.json()).toEqual({ level, hintsUsed: level })
    }
    const history = await h.history(token)
    expect(history.body.items[0]?.hintsUsed).toBe(3)
    h.close()
  })

  it('开新局会放弃进行中的旧局', async () => {
    h.scriptParser([PARSED({ lit: true })])
    const first = (await h.startGame(token)).body
    await h.ask(token, first.id, 'A', '1+1=2 吗？')
    const second = (await h.startGame(token)).body
    expect(second.id).not.toBe(first.id)
    const history = await h.history(token)
    expect(history.body.items.find((item) => item.id === first.id)?.status).toBe('abandoned')
    expect((await h.ask(token, first.id, 'A', '还能问吗？')).status).toBe(409)
    h.close()
  })

  it('不能操作别人的对局', async () => {
    const other = await freshUser('Other')
    const game = (await h.startGame(token)).body
    expect((await h.ask(other, game.id, 'A', '1+1=2 吗？')).status).toBe(404)
    expect((await h.submit(other, game.id, { A: 'True', B: 'False', C: 'Random' })).status).toBe(
      404,
    )
    expect((await h.detail(other, game.id)).status).toBe(404)
    h.close()
  })

  it('非法输入被 400 拒绝', async () => {
    const game = (await h.startGame(token)).body
    expect((await h.ask(token, game.id, 'A', '')).status).toBe(400)
    expect((await h.ask(token, game.id, 'A', 'x'.repeat(301))).status).toBe(400)
    expect((await h.ask(token, 0, 'A', '1+1=2 吗？')).status).toBe(404)
    expect((await h.ask(token, game.id, 'A', '1+1=2 吗？', 'tiny')).status).toBe(400)
    h.close()
  })
})

describe('历史', () => {
  it('进行中不公开真相；结束后公开身份、语言与每问的解析', async () => {
    h = await createHarness()
    await h.seedUser('Player')
    token = (await h.login('Player')).body.token
    await h.seedUser('Admin', { isAdmin: true })
    const admin = (await h.login('Admin')).body.token

    h.scriptParser([PARSED(EMBEDDED), PARSED(null)])
    const game = (await h.startGame(token)).body
    await h.ask(token, game.id, 'B', '如果我问你「A 是随机之神吗」，你会回答 Ja 吗？')
    await h.ask(token, game.id, 'B', '你叫什么名字？')

    const whileActive = await h.detail(token, game.id)
    expect(GameDetailSchema.parse(whileActive.body)).toMatchObject({ status: 'active' })
    expect(whileActive.body).not.toHaveProperty('identities')
    expect((await h.detail(admin, game.id)).body.status).toBe('active')

    await h.submit(token, game.id, h.truth(game.id).identities)
    const finished = GameDetailSchema.parse((await h.detail(token, game.id)).body)
    expect(finished.status).toBe('won')
    if (finished.status === 'active') throw new Error('应已结束')
    expect(finished.identities).toEqual(h.truth(game.id).identities)
    expect(finished.moves.map((move) => [move.answer, move.consumed, move.reading])).toEqual([
      [expect.any(String), true, EMBEDDED],
      ['silence', false, null],
    ])
    expect((await h.detail(admin, game.id)).status).toBe(200)

    const stats = HistoryResponseSchema.parse((await h.history(token)).body)
    expect(stats.stats).toMatchObject({
      games: 1,
      wins: 1,
      losses: 0,
      abandoned: 0,
      winRate: 1,
      flawlessWins: 1,
      currentStreak: 1,
    })
    h.close()
  })

  it('连胜、无提示胜场与胜率的统计', async () => {
    h = await createHarness()
    await h.seedUser('Player')
    token = (await h.login('Player')).body.token
    const play = async (win: boolean, hint = 0) => {
      const game = (await h.startGame(token)).body
      if (hint > 0) {
        await h.app.request(`/api/game/${game.id}/hint`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify({ level: hint }),
        })
      }
      const truth = h.truth(game.id).identities
      // 把前两位对调，必定猜错
      await h.submit(token, game.id, win ? truth : { ...truth, A: truth.B, B: truth.A })
    }
    await play(true)
    await play(true, 1)
    await play(false)
    await play(true)
    expect((await h.history(token)).body.stats).toEqual({
      games: 4,
      wins: 3,
      losses: 1,
      abandoned: 0,
      winRate: 0.75,
      currentStreak: 1,
      bestStreak: 2,
      flawlessWins: 2,
    })
    h.close()
  })
})

describe('管理后台', () => {
  it('非管理员一律 403', async () => {
    h = await createHarness()
    token = await freshUser('Mortal')
    for (const route of [
      '/api/admin/stats',
      '/api/admin/users',
      '/api/admin/games',
      '/api/admin/llm',
    ]) {
      expect(
        (await h.app.request(route, { headers: { authorization: `Bearer ${token}` } })).status,
      ).toBe(403)
    }
    h.close()
  })

  it('统计、用户列表与停用', async () => {
    h = await createHarness()
    token = await freshUser('Player')
    h.scriptParser([PARSED({ lit: true })])
    const game = (await h.startGame(token)).body
    await h.ask(token, game.id, 'A', '1+1=2 吗？')
    await h.submit(token, game.id, h.truth(game.id).identities)
    await h.seedUser('Admin', { isAdmin: true })
    const admin = (await h.login('Admin')).body.token
    const get = async (route: string) =>
      h.app.request(route, { headers: { authorization: `Bearer ${admin}` } })

    expect(AdminStatsSchema.parse(await (await get('/api/admin/stats')).json())).toMatchObject({
      users: 2,
      games: 1,
      wins: 1,
      activeGames: 0,
      winRate: 1,
    })
    const users = AdminUserSchema.array().parse(await (await get('/api/admin/users')).json())
    expect(users.find((user) => user.id === 'Player')).toMatchObject({
      games: 1,
      wins: 1,
      winRate: 1,
      isAdmin: false,
    })
    expect(users.find((user) => user.id === 'Admin')).toMatchObject({ isAdmin: true, games: 0 })

    const games = z
      .object({ total: z.number(), items: z.array(AdminGameSchema) })
      .parse(await (await get('/api/admin/games')).json())
    expect(games.total).toBe(1)
    expect(games.items[0]).toMatchObject({
      id: game.id,
      userId: 'Player',
      status: 'won',
      questionsUsed: 1,
    })

    const disable = (id: string, isDisabled: boolean) =>
      h.app.request(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${admin}` },
        body: JSON.stringify({ isDisabled }),
      })
    expect((await disable('Player', true)).status).toBe(200)
    expect((await h.login('Player')).status).toBe(403)
    expect((await disable('root', true)).status).toBe(409)
    expect((await disable('Admin', true)).status).toBe(409)
    expect((await disable('ghost', true)).status).toBe(404)
    h.close()
  })

  it('语言服务配置：密钥脱敏、覆盖持久化、可清除回落', async () => {
    h = await createHarness()
    await h.seedUser('Admin', { isAdmin: true })
    const admin = (await h.login('Admin')).body.token
    const call = (route: string, method = 'GET', body?: unknown) =>
      h.app.request(route, {
        method,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${admin}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      })

    const initial = LlmConfigViewSchema.parse(await (await call('/api/admin/llm')).json())
    expect(initial).toMatchObject({
      mock: true,
      hasApiKey: false,
      apiKeyHint: '',
      sources: { mock: 'env', model: 'env' },
    })

    const updated = LlmConfigViewSchema.parse(
      await (
        await call('/api/admin/llm', 'PUT', {
          mock: false,
          baseUrl: 'http://llm.invalid/v1',
          apiKey: 'sk-secret-abcdef1234',
          model: 'flash-model',
          temperature: 0.2,
        })
      ).json(),
    )
    expect(updated).toMatchObject({
      mock: false,
      model: 'flash-model',
      hasApiKey: true,
      apiKeyHint: '••••1234',
    })
    expect(JSON.stringify(updated)).not.toContain('sk-secret-abcdef1234')
    expect(updated.sources).toMatchObject({
      mock: 'override',
      baseUrl: 'override',
      apiKey: 'override',
      timeoutMs: 'env',
    })

    // 密钥留空 = 不改动
    const kept = LlmConfigViewSchema.parse(
      await (await call('/api/admin/llm', 'PUT', { model: 'flash-model-2' })).json(),
    )
    expect(kept.apiKeyHint).toBe('••••1234')

    const cleared = LlmConfigViewSchema.parse(
      await (
        await call('/api/admin/llm', 'PUT', { clearApiKey: true, mock: null, model: null })
      ).json(),
    )
    expect(cleared).toMatchObject({
      hasApiKey: false,
      apiKeyHint: '',
      mock: true,
      model: '',
      sources: { mock: 'env', model: 'env', apiKey: 'env' },
    })
    expect((await call('/api/admin/llm', 'PUT', { baseUrl: 'not-a-url' })).status).toBe(400)
    h.close()
  })

  it('连通性测试在影子模式下返回样例解析', async () => {
    h = await createHarness()
    await h.seedUser('Admin', { isAdmin: true })
    const admin = (await h.login('Admin')).body.token
    const res = await h.app.request('/api/admin/llm/test', {
      method: 'POST',
      headers: { authorization: `Bearer ${admin}` },
    })
    expect(LlmTestResponseSchema.parse(await res.json())).toMatchObject({ ok: true, mock: true })
    h.close()
  })
})
