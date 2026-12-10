/**
 * 解析器离线评测：用真实的语言模型跑一遍基准用例，报告解析准确率。
 *
 *   npm run bench:oracle -- [model ...]
 *
 * 凭据来源（二选一）：
 *   - 环境变量 BENCH_LLM_BASE_URL / BENCH_LLM_API_KEY / BENCH_LLM_MODEL（逗号分隔多个模型）
 *   - ~/.codex/config.toml 里的 [model_providers.hub] 段
 *
 * 只评测"翻译"这一环：每条用例期望的形式化理解写在 packages/oracle/src/bench.ts，
 * 与世界真相无关，所以评测结果可以直接代表神谕的公正程度。
 */

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import {
  ORACLE_BENCH_CASES,
  buildParseMessages,
  readParserReply,
  type Prop,
} from '@three-gods/oracle'
import { OpenAiChatCompleter } from '../apps/server/src/llm/client.ts'

interface Credentials {
  baseUrl: string
  apiKey: string
  models: string[]
}

const DEFAULT_MODELS = ['deepseek-flash', 'glm-5.3-flash']

function loadCredentials(): Credentials {
  const cliModels = process.argv.slice(2)
  const { BENCH_LLM_BASE_URL, BENCH_LLM_API_KEY, BENCH_LLM_MODEL } = process.env

  if (BENCH_LLM_BASE_URL && BENCH_LLM_API_KEY) {
    const models = cliModels.length
      ? cliModels
      : (BENCH_LLM_MODEL ?? '')
          .split(',')
          .map((model) => model.trim())
          .filter(Boolean)
    if (models.length === 0) {
      throw new Error('请通过命令行参数或 BENCH_LLM_MODEL 指定至少一个模型')
    }
    return { baseUrl: BENCH_LLM_BASE_URL, apiKey: BENCH_LLM_API_KEY, models }
  }

  const file = path.join(homedir(), '.codex', 'config.toml')
  const block = readFileSync(file, 'utf8').match(/\[model_providers\.hub\]\n([\s\S]*?)(?=\n\[|$)/)
  if (!block) {
    throw new Error('未找到 hub 配置，请设置 BENCH_LLM_* 环境变量')
  }
  return {
    baseUrl: /base_url = "([^"]+)"/.exec(block[1])?.[1] ?? '',
    apiKey: /experimental_bearer_token = "([^"]+)"/.exec(block[1])?.[1] ?? '',
    models: cliModels.length ? cliModels : DEFAULT_MODELS,
  }
}

const canonical = (prop: Prop | null): string => JSON.stringify(prop)

/** 网关按用户限流时，靠这两个旋钮把请求摊开：并发数、两次请求之间的最小间隔。 */
const CONCURRENCY = Math.max(1, Number(process.env.BENCH_CONCURRENCY ?? 4))
const INTERVAL_MS = Math.max(0, Number(process.env.BENCH_INTERVAL_MS ?? 0))

function makeLimiter(intervalMs: number): () => Promise<void> {
  let nextAt = 0
  return async () => {
    if (intervalMs <= 0) {
      return
    }
    const now = Date.now()
    const wait = Math.max(0, nextAt - now)
    nextAt = Math.max(now, nextAt) + intervalMs
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
}

async function pool<T, R>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: size }, async () => {
      for (let index = next; index < items.length; index = next) {
        next += 1
        results[index] = await work(items[index])
      }
    }),
  )
  return results
}

async function evaluateModel(credentials: Credentials, model: string): Promise<void> {
  const completer = new OpenAiChatCompleter(() => credentials)
  const limit = makeLimiter(INTERVAL_MS)
  const results = await pool(ORACLE_BENCH_CASES, CONCURRENCY, async (item) => {
    const started = performance.now()
    try {
      await limit()
      const reply = await completer.complete({
        model,
        messages: buildParseMessages(item.q),
        temperature: 0,
        maxTokens: 2048,
        jsonMode: true,
        timeoutMs: 60000,
      })
      const parsed = readParserReply(reply.content)
      return {
        ok:
          parsed.ok &&
          item.expect.some((candidate) => canonical(candidate) === canonical(parsed.prop)),
        raw: reply.content,
        error: parsed.ok ? null : parsed.detail,
        ms: performance.now() - started,
      }
    } catch (error) {
      return {
        ok: false,
        raw: '',
        error: (error as Error).message,
        ms: performance.now() - started,
      }
    }
  })

  const byTag = new Map<string, { hit: number; total: number }>()
  const failures: string[] = []
  results.forEach((result, index) => {
    const item = ORACLE_BENCH_CASES[index]
    if (!item) return
    const bucket = byTag.get(item.tag) ?? { hit: 0, total: 0 }
    bucket.total += 1
    if (result.ok) {
      bucket.hit += 1
    } else {
      failures.push(
        [
          `  ✗ [${item.tag}] ${item.q}`,
          `      期望: ${item.expect.map(canonical).join('  |  ')}`,
          `      实际: ${result.error ? `解析失败（${result.error}）` : canonical(JSON.parse(result.raw).p)}`,
          result.error ? `      原文: ${result.raw.slice(0, 200)}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      )
    }
    byTag.set(item.tag, bucket)
  })

  const hit = results.filter((result) => result.ok).length
  const latency = results.map((result) => result.ms).sort((a, b) => a - b)
  console.log(`\n═══ ${model} ═══`)
  console.log(`准确率: ${hit}/${results.length} = ${((hit / results.length) * 100).toFixed(1)}%`)
  console.log(
    `延迟: p50 ${latency[Math.floor(latency.length * 0.5)]?.toFixed(0)}ms / p95 ${latency[Math.floor(latency.length * 0.95)]?.toFixed(0)}ms`,
  )
  console.log(
    '分类: ' + [...byTag].map(([tag, bucket]) => `${tag} ${bucket.hit}/${bucket.total}`).join('  '),
  )
  if (failures.length) {
    console.log('失败用例:')
    console.log(failures.join('\n'))
  }
}

async function main(): Promise<void> {
  const credentials = loadCredentials()
  console.log(
    `评测 ${ORACLE_BENCH_CASES.length} 条用例 · 网关 ${credentials.baseUrl} · 模型 ${credentials.models.join(', ')} · 并发 ${CONCURRENCY} · 间隔 ${INTERVAL_MS}ms`,
  )
  for (const model of credentials.models) {
    await evaluateModel(credentials, model)
  }
}

main().catch((error: unknown) => {
  console.error((error as Error).message)
  process.exitCode = 1
})
