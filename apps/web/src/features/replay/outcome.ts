import type { FinishedGameDetail } from '@three-gods/shared'

/** 一局的结果对应哪条文案。 */
export function outcomeLabel(
  game: FinishedGameDetail,
): 'game.revealVictory' | 'game.revealDefeat' | 'history.abandoned' {
  if (game.status === 'won') {
    return 'game.revealVictory'
  }
  return game.status === 'lost' ? 'game.revealDefeat' : 'history.abandoned'
}
