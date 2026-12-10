import type { ChatCompleter } from '../llm/client'
import type { QuestionParser } from '../llm/parser'
import type { LlmConfig } from '../llm/settings'
import type { GameService } from '../game/service'
import type { Config } from '../config'
import type { DB } from '../db/database'
import type { Logger } from '../logging'

/** 组装 HTTP 应用所需的全部依赖；测试里可以逐个替换。 */
export interface AppDeps {
  config: Config
  db: DB
  logger: Logger
  games: GameService
  parser: QuestionParser
  completer: ChatCompleter
  /** 语言服务的环境基线（运行时覆盖值在数据库里）。 */
  llmBaseline: LlmConfig
  /** 前端构建产物目录；为 null 时不托管静态资源（纯 API 模式 / 测试）。 */
  staticDir: string | null
}
