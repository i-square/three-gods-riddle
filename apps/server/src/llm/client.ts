import type { ChatMessage } from '@three-gods/oracle'

/**
 * OpenAI 兼容的 chat.completions 客户端。
 * 故意不引入 SDK：这里只需要一个带超时的 POST，自己写反而更可控。
 */

export interface ChatCompletionRequest {
  model: string
  messages: ChatMessage[]
  temperature: number
  maxTokens: number
  /** 请求方要求模型输出 JSON 对象（response_format）。 */
  jsonMode: boolean
  timeoutMs: number
}

export interface ChatCompletionResult {
  content: string
  finishReason: string | null
  latencyMs: number
}

export type LlmErrorCode = 'not_configured' | 'timeout' | 'network' | 'http' | 'empty'

export class LlmError extends Error {
  readonly code: LlmErrorCode
  readonly status: number | null

  constructor(code: LlmErrorCode, message: string, status: number | null = null) {
    super(message)
    this.name = 'LlmError'
    this.code = code
    this.status = status
  }
}

export interface EndpointCredentials {
  baseUrl: string
  apiKey: string
}

export interface ChatCompleter {
  complete(request: ChatCompletionRequest): Promise<ChatCompletionResult>
}

interface ChatResponse {
  choices?: Array<{
    message?: { content?: unknown }
    finish_reason?: string | null
  }>
}

function extractContent(content: unknown): string {
  if (typeof content === 'string') {
    return content.trim()
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === 'object' && 'text' in part ? String(part.text) : ''))
      .join('')
      .trim()
  }
  return ''
}

function summarize(body: string): string {
  return body.replace(/\s+/g, ' ').slice(0, 240)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
}

const BACKOFF_MS = [400, 1200]
/** 网关限流时说等多久就等多久，但最多等这么久——再久就不如把错误交给玩家重试。 */
const MAX_RETRY_WAIT_MS = 20_000

function clampWait(ms: number): number {
  return Math.min(Math.max(ms, 0), MAX_RETRY_WAIT_MS)
}

function readSeconds(value: unknown): number | null {
  const seconds = typeof value === 'string' ? Number(value) : value
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 ? seconds : null
}

/** 有些网关把等待时长放在响应体里（如 details.retry_after）。 */
function parseRetryAfter(body: string): number | null {
  try {
    const data = JSON.parse(body) as Record<string, unknown>
    const details = data.details as Record<string, unknown> | undefined
    const error = data.error as Record<string, unknown> | undefined
    const errorDetails = error?.details as Record<string, unknown> | undefined
    return (
      readSeconds(details?.retry_after) ??
      readSeconds(data.retry_after) ??
      readSeconds(errorDetails?.retry_after)
    )
  } catch {
    return null
  }
}

/** 限流响应里网关要求的等待时长；没给就用指数退避。 */
function retryWaitMs(response: Response, body: string, fallbackMs: number): number {
  const header = response.headers.get('retry-after')?.trim()
  if (header) {
    const seconds = readSeconds(header)
    if (seconds !== null) {
      return clampWait(seconds * 1000)
    }
    const at = Date.parse(header)
    if (!Number.isNaN(at)) {
      return clampWait(at - Date.now())
    }
  }
  const seconds = parseRetryAfter(body)
  return seconds === null ? fallbackMs : clampWait(seconds * 1000)
}

export class OpenAiChatCompleter implements ChatCompleter {
  readonly maxAttempts: number
  readonly #credentials: () => EndpointCredentials

  constructor(credentials: () => EndpointCredentials, options: { maxAttempts?: number } = {}) {
    this.#credentials = credentials
    this.maxAttempts = options.maxAttempts ?? 3
  }

  async complete(request: ChatCompletionRequest): Promise<ChatCompletionResult> {
    const { baseUrl, apiKey } = this.#credentials()
    if (!baseUrl || !apiKey) {
      throw new LlmError('not_configured', '语言服务尚未配置 base URL 或 API key')
    }
    const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`
    let jsonMode = request.jsonMode

    for (let attempt = 1; ; attempt += 1) {
      const startedAt = performance.now()
      const body: Record<string, unknown> = {
        model: request.model,
        messages: request.messages,
        temperature: request.temperature,
        max_tokens: request.maxTokens,
      }
      if (jsonMode) {
        body.response_format = { type: 'json_object' }
      }

      let response: Response
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(request.timeoutMs),
        })
      } catch (error) {
        if (isAbort(error)) {
          throw new LlmError('timeout', `语言服务在 ${request.timeoutMs}ms 内没有响应`)
        }
        if (attempt < this.maxAttempts) {
          await delay(BACKOFF_MS[attempt - 1] ?? 400)
          continue
        }
        throw new LlmError(
          'network',
          `无法连接语言服务：${error instanceof Error ? error.message : String(error)}`,
        )
      }

      if (!response.ok) {
        const text = await response.text()
        // 并非所有网关都支持 response_format：被明确拒绝时退回普通模式重试一次
        if (
          response.status === 400 &&
          jsonMode &&
          /response_format|json_object|json mode/i.test(text)
        ) {
          jsonMode = false
          continue
        }
        if ((response.status === 429 || response.status >= 500) && attempt < this.maxAttempts) {
          await delay(retryWaitMs(response, text, BACKOFF_MS[attempt - 1] ?? 400))
          continue
        }
        throw new LlmError(
          'http',
          `语言服务返回 ${response.status}：${summarize(text)}`,
          response.status,
        )
      }

      let data: ChatResponse
      try {
        data = (await response.json()) as ChatResponse
      } catch {
        throw new LlmError('http', '语言服务返回了无法解析的内容', response.status)
      }
      const choice = data.choices?.[0]
      const content = extractContent(choice?.message?.content)
      if (!content) {
        throw new LlmError(
          'empty',
          choice?.finish_reason === 'length'
            ? '模型输出因 max_tokens 太小而被截断'
            : '模型返回了空内容',
        )
      }
      return {
        content,
        finishReason: choice?.finish_reason ?? null,
        latencyMs: performance.now() - startedAt,
      }
    }
  }
}
