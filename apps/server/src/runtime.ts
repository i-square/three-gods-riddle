import { hashSync } from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import type { QuestionParser } from './llm/parser'
import { LlmQuestionParser, MockQuestionParser } from './llm/parser'
import { OpenAiChatCompleter, type ChatCompleter } from './llm/client'
import { resolveLlmConfig, usesMockParser, type LlmConfig } from './llm/settings'
import type { Config } from './config'
import type { DB } from './db/database'
import { findUser, insertUser } from './db/users'
import type { Logger } from './logging'

/** 进程装配：把配置、数据库、语言服务组合成可用的对象。 */

/** 确保内置管理员存在；只在首次启动（库里没有 root）时创建。 */
export function bootstrapRoot(db: DB, config: Config, logger: Logger): void {
  if (findUser(db, 'root')) {
    return
  }
  const generated = config.ROOT_PASSWORD === ''
  const password = generated ? randomBytes(12).toString('base64url') : config.ROOT_PASSWORD
  insertUser(db, {
    id: 'root',
    passwordHash: hashSync(password, 10),
    isAdmin: true,
    mustChangePassword: true,
    isDisabled: false,
  })
  if (generated) {
    logger.warn('root 账号已创建，初始密码（仅显示这一次）', { password })
  } else {
    logger.info('root 账号已创建，初始密码来自 ROOT_PASSWORD')
  }
}

/** 语言服务客户端：每次调用时读取当前生效的连接信息，所以后台改完立即生效。 */
export function createCompleter(db: DB, baseline: LlmConfig): OpenAiChatCompleter {
  return new OpenAiChatCompleter(() => {
    const current = resolveLlmConfig(db, baseline).current
    return { baseUrl: current.baseUrl, apiKey: current.apiKey }
  })
}

/** 运行时解析器：按当前配置在"真实模型"与"本地影子解析器"之间切换。 */
export function createRuntimeParser(
  db: DB,
  baseline: LlmConfig,
  completer: ChatCompleter,
): QuestionParser {
  const llm = new LlmQuestionParser(completer, () => resolveLlmConfig(db, baseline).current)
  const mock = new MockQuestionParser()
  return {
    parse(question) {
      return usesMockParser(resolveLlmConfig(db, baseline).current)
        ? mock.parse(question)
        : llm.parse(question)
    },
  }
}

export function describeLlmSetup(db: DB, baseline: LlmConfig): string {
  const current = resolveLlmConfig(db, baseline).current
  if (usesMockParser(current)) {
    return current.mock ? '影子解析模式（不访问外部服务）' : '影子解析模式（语言服务未配置）'
  }
  return `${current.baseUrl} · ${current.model}`
}
