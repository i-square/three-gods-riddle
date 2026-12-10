import { existsSync } from 'node:fs'
import path from 'node:path'
import type { Ready } from '@three-gods/shared'
import { Hono } from 'hono'
import { integer, type Row } from '../../db/database'
import { setSetting } from '../../db/settings'
import { isLlmConfigured, resolveLlmConfig } from '../../llm/settings'
import type { AppDeps } from '../deps'

type Check = { status: 'ok' | 'warning' | 'error'; detail: string }

/**
 * 存活探针：进程还在就返回 200。
 * 容器编排只需要知道"要不要重启我"，所以这里不做任何依赖检查。
 */
export function createSystemRoutes(deps: AppDeps): Hono {
  const app = new Hono()

  app.get('/health', (c) => c.json({ status: 'ok', time: new Date().toISOString() }))

  /**
   * 就绪探针：真正走一遍"数据库可写"的路径。
   * 1.x 的教训是健康检查只看进程——数据库其实已经写不进去，注册和开局全 500，探针却还是绿的。
   */
  app.get('/ready', (c) => {
    const checks: Record<string, Check> = {}

    try {
      setSetting(deps.db, 'health.probe', new Date().toISOString())
      const row = deps.db.prepare('SELECT 1 AS ok').get() as Row | undefined
      if (integer(row ?? {}, 'ok') !== 1) {
        throw new Error('查询结果异常')
      }
      checks.database = { status: 'ok', detail: '可读可写' }
    } catch (error) {
      checks.database = {
        status: 'error',
        detail: error instanceof Error ? error.message : String(error),
      }
    }

    const llm = resolveLlmConfig(deps.db, deps.llmBaseline).current
    checks.llm = llm.mock
      ? { status: 'ok', detail: '影子解析模式（不访问外部服务）' }
      : isLlmConfigured(llm)
        ? { status: 'ok', detail: `已配置：${llm.model}` }
        : { status: 'warning', detail: '未配置语言服务：神明将无法回应' }

    checks.frontend =
      deps.staticDir !== null && existsSync(path.join(deps.staticDir, 'index.html'))
        ? { status: 'ok', detail: '已托管' }
        : { status: 'warning', detail: '未找到前端构建产物' }

    const statuses = Object.values(checks).map((check) => check.status)
    const status = statuses.includes('error')
      ? 'not_ready'
      : statuses.includes('warning')
        ? 'degraded'
        : 'ready'
    const body: Ready = { status, time: new Date().toISOString(), checks }
    return c.json(body, status === 'not_ready' ? 503 : 200)
  })

  return app
}
