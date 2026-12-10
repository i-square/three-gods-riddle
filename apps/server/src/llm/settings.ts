import type { LlmConfigUpdate, LlmConfigView, LlmSource } from '@three-gods/shared'
import type { Config } from '../config'
import type { DB } from '../db/database'
import { deleteSetting, getSetting, setSetting } from '../db/settings'

/**
 * 语言服务配置：环境变量给出基线，管理后台可以在运行时覆盖其中任意几项，
 * 覆盖值存进数据库（重启不丢）。API key 只以脱敏形式回显。
 */

export interface LlmConfig {
  mock: boolean
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
  maxTokens: number
  timeoutMs: number
}

type Override = Partial<LlmConfig>

export const OVERRIDE_KEY = 'llm.override'

const FIELDS = [
  'mock',
  'baseUrl',
  'apiKey',
  'model',
  'temperature',
  'maxTokens',
  'timeoutMs',
] as const
type Field = (typeof FIELDS)[number]

export type LlmSources = Record<Field, LlmSource>

export interface ResolvedLlmConfig {
  current: LlmConfig
  sources: LlmSources
}

export function envBaseline(config: Config): LlmConfig {
  return {
    mock: config.MOCK_LLM,
    baseUrl: config.LLM_BASE_URL,
    apiKey: config.LLM_API_KEY,
    model: config.LLM_MODEL,
    temperature: config.LLM_TEMPERATURE,
    maxTokens: config.LLM_MAX_TOKENS,
    timeoutMs: config.LLM_TIMEOUT_MS,
  }
}

/** 至少要有一条可用路径：要么走本地影子解析，要么三项连接信息齐全。 */
export function isLlmConfigured(config: LlmConfig): boolean {
  return config.mock || (config.baseUrl !== '' && config.apiKey !== '' && config.model !== '')
}

/**
 * 实际生效的解析方式。连接信息不齐时自动退回影子解析：
 * 部署时忘了填语言服务，神明仍然能用最常见的几种问法应个急，而不是一问就报错。
 */
export function usesMockParser(config: LlmConfig): boolean {
  return config.mock || !isLlmConfigured(config)
}

function readOverride(db: DB): Override {
  const raw = getSetting(db, OVERRIDE_KEY)
  if (!raw) {
    return {}
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Override)
      : {}
  } catch {
    return {}
  }
}

/** 把环境基线与数据库里的覆盖值合并，并标明每个字段的来源。 */
export function resolveLlmConfig(db: DB, baseline: LlmConfig): ResolvedLlmConfig {
  const override = readOverride(db)
  const current = { ...baseline }
  const sources = {} as LlmSources
  for (const field of FIELDS) {
    const value = override[field]
    if (value !== undefined) {
      Object.assign(current, { [field]: value })
      sources[field] = 'override'
    } else {
      sources[field] = 'env'
    }
  }
  return { current, sources }
}

/**
 * 应用一次更新并返回合并后的配置。
 * 值为 `null` 表示清除该字段的覆盖、回落到环境变量；API key 留空或省略表示不改动。
 */
export function applyLlmOverride(
  db: DB,
  baseline: LlmConfig,
  patch: LlmConfigUpdate,
): ResolvedLlmConfig {
  const override = readOverride(db)
  const writable = override as Record<string, unknown>

  for (const field of FIELDS) {
    if (field === 'apiKey' || !(field in patch)) {
      continue
    }
    const value = patch[field]
    if (value === null) {
      delete writable[field]
    } else if (value !== undefined) {
      writable[field] = value
    }
  }
  const newKey = patch.apiKey?.trim()
  if (newKey) {
    writable.apiKey = newKey
  } else if (patch.clearApiKey) {
    delete writable.apiKey
  }

  if (Object.keys(writable).length === 0) {
    deleteSetting(db, OVERRIDE_KEY)
  } else {
    setSetting(db, OVERRIDE_KEY, JSON.stringify(override))
  }
  return resolveLlmConfig(db, baseline)
}

export function maskKey(apiKey: string): string {
  if (!apiKey) {
    return ''
  }
  return apiKey.length <= 8 ? '•'.repeat(apiKey.length) : `••••${apiKey.slice(-4)}`
}

export function toLlmConfigView(current: LlmConfig, sources: LlmSources): LlmConfigView {
  return {
    mock: current.mock,
    baseUrl: current.baseUrl,
    model: current.model,
    temperature: current.temperature,
    maxTokens: current.maxTokens,
    timeoutMs: current.timeoutMs,
    hasApiKey: current.apiKey !== '',
    apiKeyHint: maskKey(current.apiKey),
    sources,
  }
}
