import {
  buildParseMessages,
  mockParse,
  readParserReply,
  type ChatMessage,
  type Prop,
} from '@three-gods/oracle'
import type { LlmConfig } from './settings'

/**
 * 问题解析器：把玩家的原话翻译成命题。
 *
 * 安全模型的核心：解析请求里不包含任何世界真相（谁是随机之神、Ja 的含义），
 * 所以模型既不可能被套话，也不可能"算错"——它只负责翻译。
 * 解析结果与世界无关，因此同一句话可以跨对局缓存。
 */

export type ParseOutcome =
  | { ok: true; prop: Prop | null; source: 'cache' | 'llm' | 'mock'; cached: boolean }
  | { ok: false; reason: 'unparseable' | 'unavailable'; detail: string }

export interface QuestionParser {
  parse(question: string): Promise<ParseOutcome>
}

/** 统一全角/半角与空白，作为缓存键；原始问题原样保留用于展示。 */
export function normalizeQuestion(question: string): string {
  return question.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** 插入顺序即访问顺序的简易 LRU。 */
class Lru<V> {
  readonly #map = new Map<string, V>()
  readonly #limit: number

  constructor(limit: number) {
    this.#limit = limit
  }

  get(key: string): V | undefined {
    const value = this.#map.get(key)
    if (value !== undefined) {
      this.#map.delete(key)
      this.#map.set(key, value)
    }
    return value
  }

  set(key: string, value: V): void {
    this.#map.delete(key)
    this.#map.set(key, value)
    const oldest = this.#map.keys().next().value
    if (this.#map.size > this.#limit && typeof oldest === 'string') {
      this.#map.delete(oldest)
    }
  }
}

export interface Completer {
  complete(request: {
    model: string
    messages: ChatMessage[]
    temperature: number
    maxTokens: number
    jsonMode: boolean
    timeoutMs: number
  }): Promise<{ content: string; finishReason: string | null }>
}

/** 模型这一轮的产出：一个命题、或两种失败之一。 */
type ModelReply =
  | { kind: 'prop'; prop: Prop | null }
  | { kind: 'unavailable'; detail: string }
  | { kind: 'unparseable'; detail: string }

export class LlmQuestionParser implements QuestionParser {
  readonly #completer: Completer
  readonly #config: () => LlmConfig
  readonly #cache = new Lru<Prop | null>(4096)

  constructor(completer: Completer, config: () => LlmConfig) {
    this.#completer = completer
    this.#config = config
  }

  async parse(question: string): Promise<ParseOutcome> {
    const key = normalizeQuestion(question)
    const cached = this.#cache.get(key)
    if (cached !== undefined) {
      return { ok: true, prop: cached, source: 'cache', cached: true }
    }
    const reply = await this.#askModel(question)
    if (reply.kind === 'unavailable' || reply.kind === 'unparseable') {
      return { ok: false, reason: reply.kind, detail: reply.detail }
    }
    this.#cache.set(key, reply.prop)
    return { ok: true, prop: reply.prop, source: 'llm', cached: false }
  }

  /** 首次输出不合法时，带上错误原因让模型纠正一次；输出被截断则放大 max_tokens 重来。 */
  async #askModel(question: string): Promise<ModelReply> {
    const config = this.#config()
    let maxTokens = config.maxTokens
    let previous: string | undefined
    let feedback: string | undefined

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      let content: string
      try {
        const result = await this.#completer.complete({
          model: config.model,
          messages: buildParseMessages(question, previous, feedback),
          temperature: config.temperature,
          maxTokens,
          jsonMode: true,
          timeoutMs: config.timeoutMs,
        })
        content = result.content
      } catch (error) {
        if ((error as { code?: string }).code === 'empty' && attempt === 1) {
          maxTokens = Math.min(32768, maxTokens * 4)
          continue
        }
        return {
          kind: 'unavailable',
          detail: error instanceof Error ? error.message : String(error),
        }
      }

      const reply = readParserReply(content)
      if (reply.ok) {
        return { kind: 'prop', prop: reply.prop }
      }
      previous = content
      feedback = reply.detail
    }
    return { kind: 'unparseable', detail: feedback ?? '模型未能给出合法的命题' }
  }
}

/** 本地影子解析器：不联网，只认最常见的问法；用于测试与降级运行。 */
export class MockQuestionParser implements QuestionParser {
  async parse(question: string): Promise<ParseOutcome> {
    return { ok: true, prop: mockParse(question), source: 'mock', cached: false }
  }
}

/** 测试与基准脚本使用的"剧本解析器"：按顺序返回预设结果。 */
export class ScriptedQuestionParser implements QuestionParser {
  readonly #script: ParseOutcome[]
  #index = 0

  constructor(script: ParseOutcome[]) {
    this.#script = script
  }

  async parse(): Promise<ParseOutcome> {
    const outcome = this.#script[this.#index]
    this.#index += 1
    if (!outcome) {
      throw new Error('剧本解析器已用尽预设结果')
    }
    return outcome
  }
}
