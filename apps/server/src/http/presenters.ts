import type { AdminGame, HistoryItem } from '@three-gods/shared'
import type { HistoryRecord } from '../db/games'

/** 数据库记录 → 接口返回体的纯函数（不含任何业务判断）。 */

export function toHistoryItem(record: HistoryRecord): HistoryItem {
  return {
    id: record.id,
    status: record.status,
    maxQuestions: record.maxQuestions,
    questionsUsed: record.questionsUsed,
    hintsUsed: record.hintsUsed,
    createdAt: record.createdAt,
    finishedAt: record.finishedAt,
  }
}

export function toAdminGame(record: HistoryRecord): AdminGame {
  return { ...toHistoryItem(record), userId: record.userId }
}
