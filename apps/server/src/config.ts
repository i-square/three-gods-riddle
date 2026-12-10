import { existsSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

/**
 * 运行配置：全部来自环境变量，启动时一次性解析、校验。
 * 配置不合法就直接拒绝启动——宁可起不来，也不要带着错误配置"看起来在跑"。
 */

/** 旧实现写死在代码里的默认密钥，早已随 git 历史公开，生产环境不得沿用。 */
export const COMPROMISED_SECRET = '09d25e094faa6ca2556c818166b7a9563b93f7099f6f0f4caa6cf63b88e8d3e7'
export const MIN_SECRET_LENGTH = 32

/** 非生产环境没有指定 SECRET_KEY 时使用的开发密钥。它写在这里，本来就是公开的，绝不能用于生产。 */
export const DEV_SECRET_KEY = 'three-gods-development-secret-key-never-for-production'

const flag = z.preprocess((value) => {
  if (value === undefined || value === null) {
    return false
  }
  return value === true || value === 'true' || value === '1' || value === 'yes'
}, z.boolean())

const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
  w: 604800,
  y: 31536000,
}

/** 接受 90s / 30m / 12h / 7d 这类写法，统一换算成「<秒数>s」。 */
const duration = z
  .string()
  .regex(/^(\d+[smhdwy]|\d+)$/, '须形如 90s / 30m / 12h / 7d')
  .transform((value) => {
    if (/^\d+$/.test(value)) {
      return `${value}s`
    }
    const amount = Number.parseInt(value, 10)
    return `${amount * (UNIT_SECONDS[value.slice(-1)] ?? 0)}s`
  })
  .pipe(z.string())

const EnvSchema = z.object({
  NODE_ENV: z.string().optional(),
  ENVIRONMENT: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_PATH: z.string().min(1).default('data/database.db'),
  STATIC_DIR: z.string().min(1).default('apps/web/dist'),
  REGISTRATION_OPEN: flag.default(true),

  ROOT_PASSWORD: z.string().default(''),
  SECRET_KEY: z.string().default(''),
  JWT_EXPIRES: z.string().default('7d').pipe(duration),

  MOCK_LLM: flag.default(false),
  LLM_BASE_URL: z.string().default(''),
  LLM_API_KEY: z.string().default(''),
  LLM_MODEL: z.string().default(''),
  LLM_TEMPERATURE: z.coerce.number().min(0).max(2).default(0),
  LLM_MAX_TOKENS: z.coerce.number().int().min(128).max(32768).default(1024),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(25000),

  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

export type Config = z.output<typeof EnvSchema>

// 注意：zod 的 .default() 会绕过同一个 schema 上位于其后的 transform，
// 所以"带默认值 + 归一化"要写成 z.string().default(x).pipe(归一化)，默认值才会被真正归一化。

/**
 * 本地开发时自动加载 .env（容器环境由 compose 的 env_file 注入，不会走到这里）。
 * 刻意不读 deploy/.env：那是线上配置，开发时不应该被悄悄带进来。
 */
export function loadDotEnv(candidates: string[] = ['.env.local', '.env']): string | null {
  for (const candidate of candidates) {
    const file = path.resolve(candidate)
    if (existsSync(file)) {
      process.loadEnvFile(file)
      return file
    }
  }
  return null
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = EnvSchema.safeParse(env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
    )
    throw new Error(`环境变量配置不合法：\n- ${issues.join('\n- ')}`)
  }
  const config = parsed.data

  if (config.SECRET_KEY === '') {
    if (config.ENVIRONMENT === 'production') {
      // 留空的话下一步的长度校验也会拒绝；这里单独说清楚原因
      throw new Error('生产环境必须设置独立的 SECRET_KEY（例如 openssl rand -hex 32）。')
    }
    // 本地调试不必先造一把密钥；固定下来，热重启之后登录态也还在
    config.SECRET_KEY = DEV_SECRET_KEY
  }

  if (config.ENVIRONMENT === 'production') {
    if (
      config.SECRET_KEY.length < MIN_SECRET_LENGTH ||
      config.SECRET_KEY === COMPROMISED_SECRET ||
      config.SECRET_KEY === DEV_SECRET_KEY
    ) {
      throw new Error(
        `生产环境必须设置独立的 SECRET_KEY（至少 ${MIN_SECRET_LENGTH} 位随机字符，例如 openssl rand -hex 32）。`,
      )
    }
  }
  return config
}
