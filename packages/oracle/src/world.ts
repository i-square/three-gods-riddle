import type { GodId, Role, Word } from './types'

/**
 * 一个"可能世界"：三位神的真实身份 + 语言的含义。
 * `yesWord` 表示"是"的那个词，另一个词自然表示"否"。
 */
export interface World {
  readonly roles: Readonly<Record<GodId, Role>>
  readonly yesWord: Word
}

const PERMUTATIONS: ReadonlyArray<readonly [Role, Role, Role]> = [
  ['True', 'False', 'Random'],
  ['True', 'Random', 'False'],
  ['False', 'True', 'Random'],
  ['False', 'Random', 'True'],
  ['Random', 'True', 'False'],
  ['Random', 'False', 'True'],
]

export function otherWord(word: Word): Word {
  return word === 'ja' ? 'da' : 'ja'
}

/** 谜题的全部 12 种可能局面（6 种排列 × 2 种语言含义）。 */
export function allWorlds(): World[] {
  const worlds: World[] = []
  for (const [a, b, c] of PERMUTATIONS) {
    for (const yesWord of ['ja', 'da'] as const) {
      worlds.push({ roles: { A: a, B: b, C: c }, yesWord })
    }
  }
  return worlds
}

export interface Rng {
  (): number
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[items[i], items[j]] = [pick(items, j), pick(items, i)]
  }
  return items
}

function randomInt(maxExclusive: number, rng: Rng): number {
  return Math.min(maxExclusive - 1, Math.max(0, Math.floor(rng() * maxExclusive)))
}

function pick<T>(items: readonly T[], index: number): T {
  const item = items[index]
  if (item === undefined) {
    throw new RangeError(`index ${index} is out of range`)
  }
  return item
}

/** 随机生成一局的真实局面。 */
export function createWorld(rng: Rng = Math.random): World {
  const roles = shuffle<Role>(['True', 'False', 'Random'], rng)
  return {
    roles: { A: pick(roles, 0), B: pick(roles, 1), C: pick(roles, 2) },
    yesWord: randomInt(2, rng) === 0 ? 'ja' : 'da',
  }
}
