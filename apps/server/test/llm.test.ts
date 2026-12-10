import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatMessage } from '@three-gods/oracle'
import { LlmError, OpenAiChatCompleter } from '../src/llm/client'
import { LlmQuestionParser, MockQuestionParser, normalizeQuestion } from '../src/llm/parser'
import {
  applyLlmOverride,
  envBaseline,
  resolveLlmConfig,
  toLlmConfigView,
  usesMockParser,
} from '../src/llm/settings'
import { loadConfig } from '../src/config'
import { openDatabase } from '../src/db/database'
import { applyMigrations } from '../src/db/migrate'
import { createSilentLogger } from '../src/logging'

// ─── 语言服务客户端 ─────────────────────────────────────────────────────────

const REQUEST = {
  model: 'flash',
  messages: [{ role: 'user', content: 'hi' }] as ChatMessage[],
  temperature: 0,
  maxTokens: 512,
  jsonMode: true,
  timeoutMs: 5000,
}
const credentials = () => ({ baseUrl: 'http://llm.test/v1/', apiKey: 'sk-test' })

function chatResponse(content: unknown, finishReason = 'stop'): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content }, finish_reason: finishReason }] }),
    {
      status: 200,
      headers: { 'content-type': 'application/json' },
    },
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('OpenAiChatCompleter', () => {
  it('向 /chat/completions 发送请求并取出内容；支持分段内容', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init })
        return chatResponse(
          calls.length === 1
            ? '  {"p":1}  '
            : [
                { type: 'text', text: '{"p":' },
                { type: 'text', text: '2}' },
              ],
        )
      }),
    )
    const completer = new OpenAiChatCompleter(credentials)
    expect((await completer.complete(REQUEST)).content).toBe('{"p":1}')
    expect(calls[0]?.url).toBe('http://llm.test/v1/chat/completions')
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>
    expect(body).toMatchObject({
      model: 'flash',
      temperature: 0,
      max_tokens: 512,
      response_format: { type: 'json_object' },
    })
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer sk-test')
    expect((await completer.complete(REQUEST)).content).toBe('{"p":2}')
  })

  it('网关不支持 response_format 时退回普通模式重试', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('response_format is not supported', { status: 400 }))
      .mockResolvedValueOnce(chatResponse('ok'))
    vi.stubGlobal('fetch', fetchMock)
    expect((await new OpenAiChatCompleter(credentials).complete(REQUEST)).content).toBe('ok')
    const second = JSON.parse(String(fetchMock.mock.calls[1]?.[1].body)) as Record<string, unknown>
    expect(second).not.toHaveProperty('response_format')
  })

  it('限流与服务端错误自动重试；重试耗尽后抛出带状态码的错误', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('busy', { status: 503 }))
        .mockResolvedValueOnce(chatResponse('recovered')),
    )
    expect(
      (await new OpenAiChatCompleter(credentials, { maxAttempts: 3 }).complete(REQUEST)).content,
    ).toBe('recovered')

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => new Response('slow down', { status: 429 })),
    )
    const completer = new OpenAiChatCompleter(credentials, { maxAttempts: 2 })
    await expect(completer.complete(REQUEST)).rejects.toMatchObject({
      name: 'LlmError',
      code: 'http',
      status: 429,
    })
  })

  it('429 时遵守网关给出的 retry_after（响应头或响应体）', async () => {
    const fromBody = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"details":{"retry_after":0.05}}', { status: 429 }))
      .mockResolvedValueOnce(chatResponse('ok'))
    vi.stubGlobal('fetch', fromBody)
    const bodyStart = performance.now()
    expect((await new OpenAiChatCompleter(credentials).complete(REQUEST)).content).toBe('ok')
    expect(performance.now() - bodyStart).toBeGreaterThanOrEqual(40)
    expect(fromBody).toHaveBeenCalledTimes(2)

    const fromHeader = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('slow down', { status: 429, headers: { 'retry-after': '0.05' } }),
      )
      .mockResolvedValueOnce(chatResponse('ok'))
    vi.stubGlobal('fetch', fromHeader)
    const headerStart = performance.now()
    expect((await new OpenAiChatCompleter(credentials).complete(REQUEST)).content).toBe('ok')
    expect(performance.now() - headerStart).toBeGreaterThanOrEqual(40)
  })

  it('其他 4xx 不重试', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => new Response('bad key', { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(new OpenAiChatCompleter(credentials).complete(REQUEST)).rejects.toMatchObject({
      code: 'http',
      status: 401,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('超时与网络故障被归类为 timeout / network', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => {
        throw new DOMException('aborted', 'TimeoutError')
      }),
    )
    await expect(
      new OpenAiChatCompleter(credentials, { maxAttempts: 1 }).complete(REQUEST),
    ).rejects.toMatchObject({ code: 'timeout' })

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => {
        throw new TypeError('fetch failed')
      }),
    )
    await expect(
      new OpenAiChatCompleter(credentials, { maxAttempts: 1 }).complete(REQUEST),
    ).rejects.toMatchObject({ code: 'network' })
  })

  it('空内容与被截断的输出不会被当成有效回复', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(chatResponse('', 'length')))
    await expect(new OpenAiChatCompleter(credentials).complete(REQUEST)).rejects.toMatchObject({
      code: 'empty',
    })
  })

  it('未配置连接信息时直接报 not_configured，不发请求', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const bare = new OpenAiChatCompleter(() => ({ baseUrl: '', apiKey: '' }))
    await expect(bare.complete(REQUEST)).rejects.toBeInstanceOf(LlmError)
    await expect(bare.complete(REQUEST)).rejects.toMatchObject({ code: 'not_configured' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

// ─── 问题解析器 ─────────────────────────────────────────────────────────────

const CONFIG = {
  mock: false,
  baseUrl: 'http://llm.test/v1',
  apiKey: 'sk-test',
  model: 'flash',
  temperature: 0,
  maxTokens: 1024,
  timeoutMs: 5000,
}

function fakeCompleter(replies: Array<string | Error>) {
  const requests: Array<{ messages: ChatMessage[]; maxTokens: number }> = []
  const complete = vi.fn(
    async (request: { messages: ChatMessage[]; maxTokens: number; timeoutMs: number }) => {
      requests.push(request)
      const reply = replies.shift()
      if (reply instanceof Error) {
        throw reply
      }
      return { content: reply ?? '', finishReason: 'stop' }
    },
  )
  return { completer: { complete }, requests }
}

describe('LlmQuestionParser', () => {
  it('把模型回复解读成命题，并按规范化后的问题缓存', async () => {
    const { completer, requests } = fakeCompleter(['{"p":{"role":["me","True"]}}'])
    const parser = new LlmQuestionParser(completer, () => CONFIG)

    const first = await parser.parse('Are you True?')
    expect(first).toEqual({
      ok: true,
      prop: { role: ['me', 'True'] },
      source: 'llm',
      cached: false,
    })

    // 全角字符、多余空白、大小写差异都命中同一条缓存
    const second = await parser.parse('  are   YOU  true？ ')
    expect(second).toMatchObject({ ok: true, source: 'cache', cached: true })
    expect(requests).toHaveLength(1)
    expect(normalizeQuestion('Ａ  是 True 吗？')).toBe('a 是 true 吗?')
  })

  it('输出不合法时带着错误原因让模型纠正一次', async () => {
    const { completer, requests } = fakeCompleter([
      '{"p":{"role":["Z","True"]}}',
      '{"p":{"role":["A","True"]}}',
    ])
    const parser = new LlmQuestionParser(completer, () => CONFIG)
    expect(await parser.parse('Is A True?')).toMatchObject({
      ok: true,
      prop: { role: ['A', 'True'] },
    })

    const retry = requests[1]?.messages ?? []
    expect(retry.at(-2)).toEqual({ role: 'assistant', content: '{"p":{"role":["Z","True"]}}' })
    expect(String(retry.at(-1)?.content)).toContain('role[0]')
  })

  it('连续不合法 → unparseable，且不缓存失败', async () => {
    const { completer, requests } = fakeCompleter(['nope', '{"p":1}', 'still nope', '{"p":null}'])
    const parser = new LlmQuestionParser(completer, () => CONFIG)
    expect(await parser.parse(' mysteries ')).toMatchObject({ ok: false, reason: 'unparseable' })
    expect(requests).toHaveLength(3)
    expect(await parser.parse(' mysteries ')).toMatchObject({ ok: true, prop: null }) // 下一次重新请求
  })

  it('语言服务故障 → unavailable（可以原样重试），不写缓存', async () => {
    const { completer } = fakeCompleter([new Error('gateway down'), '{"p":null}'])
    const parser = new LlmQuestionParser(completer, () => CONFIG)
    expect(await parser.parse('Will it rain?')).toEqual({
      ok: false,
      reason: 'unavailable',
      detail: 'gateway down',
    })
    expect(await parser.parse('Will it rain?')).toMatchObject({ ok: true, prop: null })
  })

  it('输出因 max_tokens 被截断时，放大额度重试一次', async () => {
    const { completer, requests } = fakeCompleter([
      Object.assign(new Error('truncated'), { code: 'empty' }),
      '{"p":{"lit":true}}',
    ])
    const parser = new LlmQuestionParser(completer, () => CONFIG)
    expect(await parser.parse('Is 1+1=2?')).toMatchObject({ ok: true, prop: { lit: true } })
    expect(requests.map((request) => request.maxTokens)).toEqual([1024, 4096])
  })
})

describe('影子解析器', () => {
  it('不联网，认不出的问题返回 null', async () => {
    const parser = new MockQuestionParser()
    expect(await parser.parse('如果我问你「B 是 False 吗」，你会回答 Ja 吗？')).toMatchObject({
      source: 'mock',
    })
    expect(await parser.parse('讲个笑话')).toEqual({
      ok: true,
      prop: null,
      source: 'mock',
      cached: false,
    })
  })
})

describe('影子解析的自动回退', () => {
  it('连接信息不齐时用影子解析兜底；三项齐全才走真实模型', () => {
    expect(usesMockParser(CONFIG)).toBe(false)
    expect(usesMockParser({ ...CONFIG, baseUrl: '' })).toBe(true)
    expect(usesMockParser({ ...CONFIG, apiKey: '' })).toBe(true)
    expect(usesMockParser({ ...CONFIG, model: '' })).toBe(true)
    expect(usesMockParser({ ...CONFIG, mock: true })).toBe(true)
  })
})

describe('语言服务配置的合并', () => {
  it('基线来自环境变量，覆盖值存库并在重新读取后保持', () => {
    const db = openDatabase(':memory:')
    applyMigrations(db, createSilentLogger())
    const baseline = envBaseline(
      loadConfig({
        LLM_MODEL: 'env-model',
        LLM_BASE_URL: 'http://env.test/v1',
        LLM_API_KEY: 'sk-env',
      }),
    )

    expect(resolveLlmConfig(db, baseline).current.model).toBe('env-model')

    const afterUpdate = applyLlmOverride(db, baseline, {
      model: 'override-model',
      apiKey: 'sk-override-1234',
      mock: null,
    })
    expect(afterUpdate.current).toMatchObject({
      model: 'override-model',
      apiKey: 'sk-override-1234',
      baseUrl: 'http://env.test/v1',
    })
    expect(afterUpdate.sources).toMatchObject({
      model: 'override',
      apiKey: 'override',
      baseUrl: 'env',
      mock: 'env',
    })

    // 重新解析（等价于服务重启）后覆盖仍在
    expect(resolveLlmConfig(db, baseline).current.model).toBe('override-model')
    expect(toLlmConfigView(afterUpdate.current, afterUpdate.sources).apiKeyHint).toBe('••••1234')

    const reset = applyLlmOverride(db, baseline, { model: null, clearApiKey: true })
    expect(reset.current).toMatchObject({ model: 'env-model', apiKey: 'sk-env' })
    expect((db.prepare('SELECT COUNT(*) AS n FROM settings').get() as { n: number }).n).toBe(0)
    db.close()
  })
})
