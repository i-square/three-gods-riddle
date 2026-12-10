/**
 * 把 LLM 输出的 JSON 规范化并校验为 `Prop`。
 *
 * 这里不用 schema 库，而是手写校验器：错误信息会原样回灌给模型重试，
 * 所以需要给出"哪个位置、什么原因"这种可操作的提示。
 */

import type { GodId, GodRef, Prop, Role, Word, YesNo } from './types'

export type ParseResult = { ok: true; prop: Prop } | { ok: false; error: string }

const MAX_DEPTH = 8
const MAX_NODES = 80

/** 二元联结词。 */
const BINARY = new Set(['and', 'or', 'xor', 'iff', 'imp'])

const ROLE_ALIASES: Record<string, Role> = {
  true: 'True',
  truth: 'True',
  truthful: 'True',
  truthfulteller: 'True',
  truthteller: 'True',
  false: 'False',
  liar: 'False',
  lie: 'False',
  random: 'Random',
}

const GOD_ALIASES: Record<string, GodRef> = {
  a: 'A',
  b: 'B',
  c: 'C',
  me: 'me',
  self: 'me',
  you: 'me',
}

function normalizeToken(value: unknown): string {
  return typeof value === 'string'
    ? value
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, '')
    : ''
}

function parseRole(
  value: unknown,
  path: string,
): { ok: true; role: Role } | { ok: false; error: string } {
  const role = ROLE_ALIASES[normalizeToken(value)]
  if (!role) {
    return {
      ok: false,
      error: `${path}: expected one of "True" | "False" | "Random", got ${JSON.stringify(value)}`,
    }
  }
  return { ok: true, role }
}

function parseGodRef(
  value: unknown,
  path: string,
): { ok: true; ref: GodRef } | { ok: false; error: string } {
  const ref = GOD_ALIASES[normalizeToken(value)]
  if (!ref) {
    return {
      ok: false,
      error: `${path}: expected "A" | "B" | "C" | "me", got ${JSON.stringify(value)}`,
    }
  }
  return { ok: true, ref }
}

function parseWord(
  value: unknown,
  path: string,
): { ok: true; word: Word } | { ok: false; error: string } {
  const token = normalizeToken(value)
  if (token === 'ja' || token === 'da') {
    return { ok: true, word: token }
  }
  return { ok: false, error: `${path}: expected "ja" or "da", got ${JSON.stringify(value)}` }
}

function parseYesNo(
  value: unknown,
  path: string,
): { ok: true; value: YesNo } | { ok: false; error: string } {
  const token = normalizeToken(value)
  if (token === 'yes' || token === 'no') {
    return { ok: true, value: token }
  }
  return { ok: false, error: `${path}: expected "yes" or "no", got ${JSON.stringify(value)}` }
}

function parseAnswerWord(
  value: unknown,
  path: string,
): { ok: true; word: Word | YesNo } | { ok: false; error: string } {
  const token = normalizeToken(value)
  if (token === 'ja' || token === 'da' || token === 'yes' || token === 'no') {
    return { ok: true, word: token }
  }
  return {
    ok: false,
    error: `${path}: expected "ja" | "da" | "yes" | "no", got ${JSON.stringify(value)}`,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(error: string): ParseResult {
  return { ok: false, error }
}

/**
 * 解析并规范化一个表达式节点。
 *
 * @param input    LLM 输出的 JSON 片段
 * @param depth    当前嵌套深度
 * @param budget   可变对象，用于在递归中累计节点数
 */
export function parseNode(
  input: unknown,
  depth = 0,
  budget: { nodes: number } = { nodes: 0 },
): ParseResult {
  budget.nodes += 1
  if (budget.nodes > MAX_NODES) {
    return fail(`expression has more than ${MAX_NODES} nodes`)
  }
  if (depth > MAX_DEPTH) {
    return fail(`expression is nested deeper than ${MAX_DEPTH} levels`)
  }
  if (!isRecord(input)) {
    return fail('expression must be a JSON object')
  }

  const entries = Object.entries(input).map(
    ([key, value]) => [key.trim().toLowerCase(), value] as const,
  )
  const operators = entries.filter(([key]) => key !== 'note' && key !== 'comment')
  if (operators.length === 0) {
    return fail('expression object is empty')
  }
  if (operators.length > 1) {
    return fail(
      `expression must contain exactly one operator, found ${operators.map(([key]) => key).join(', ')}`,
    )
  }

  const entry = operators[0]
  if (!entry) {
    return fail('expression object is empty')
  }
  const [operator, value] = entry
  const path = operator

  switch (operator) {
    case 'lit': {
      if (typeof value !== 'boolean') {
        return fail(`${path}: expected true or false, got ${JSON.stringify(value)}`)
      }
      return { ok: true, prop: { lit: value } }
    }
    case 'role': {
      if (!Array.isArray(value) || value.length !== 2) {
        return fail(`${path}: expected [god, role], e.g. ["B", "Random"]`)
      }
      const ref = parseGodRef(value[0], `${path}[0]`)
      if (!ref.ok) return fail(ref.error)
      const role = parseRole(value[1], `${path}[1]`)
      if (!role.ok) return fail(role.error)
      return { ok: true, prop: { role: [ref.ref, role.role] } }
    }
    case 'means': {
      if (!Array.isArray(value) || value.length !== 2) {
        return fail(`${path}: expected [word, meaning], e.g. ["ja", "yes"]`)
      }
      const word = parseWord(value[0], `${path}[0]`)
      if (!word.ok) return fail(word.error)
      const meaning = parseYesNo(value[1], `${path}[1]`)
      if (!meaning.ok) return fail(meaning.error)
      return { ok: true, prop: { means: [word.word, meaning.value] } }
    }
    case 'says': {
      if (!Array.isArray(value) || value.length !== 3) {
        return fail(`${path}: expected [god, word, question], e.g. ["me", "ja", {...}]`)
      }
      const ref = parseGodRef(value[0], `${path}[0]`)
      if (!ref.ok) return fail(ref.error)
      const word = parseAnswerWord(value[1], `${path}[1]`)
      if (!word.ok) return fail(word.error)
      const inner = parseNode(value[2], depth + 1, budget)
      if (!inner.ok) return fail(`${path}[2] → ${inner.error}`)
      return { ok: true, prop: { says: [ref.ref, word.word, inner.prop] } }
    }
    case 'not': {
      const inner = parseNode(value, depth + 1, budget)
      if (!inner.ok) return fail(`${path} → ${inner.error}`)
      return { ok: true, prop: { not: inner.prop } }
    }
    default: {
      if (!BINARY.has(operator)) {
        return fail(`unknown operator "${operator}"`)
      }
      if (!Array.isArray(value) || value.length !== 2) {
        return fail(`${path}: expected an array of exactly two expressions`)
      }
      const left = parseNode(value[0], depth + 1, budget)
      if (!left.ok) return fail(`${path}[0] → ${left.error}`)
      const right = parseNode(value[1], depth + 1, budget)
      if (!right.ok) return fail(`${path}[1] → ${right.error}`)
      const pair: [Prop, Prop] = [left.prop, right.prop]
      switch (operator) {
        case 'and':
          return { ok: true, prop: { and: pair } }
        case 'or':
          return { ok: true, prop: { or: pair } }
        case 'xor':
          return { ok: true, prop: { xor: pair } }
        case 'iff':
          return { ok: true, prop: { iff: pair } }
        default:
          return { ok: true, prop: { imp: pair } }
      }
    }
  }
}

/** `parseNode` 的类型守卫封装。 */
export function isProp(value: unknown): value is Prop {
  return parseNode(value).ok
}

/** 判断一个（服务端已可信的）值是否为合法 Prop，非法时抛错——用于防御性地读取数据库。 */
export function assertProp(value: unknown): Prop {
  const result = parseNode(value)
  if (!result.ok) {
    throw new TypeError(`Invalid stored proposition: ${result.error}`)
  }
  return result.prop
}

/** 是否为二元联结词节点（and / or / xor / iff / imp）。 */
export function isBinary(prop: Prop): boolean {
  return 'and' in prop || 'or' in prop || 'xor' in prop || 'iff' in prop || 'imp' in prop
}

/**
 * 取出二元联结词的两个操作数。
 * 调用前应先用 `isBinary` 判断；对其他节点调用会抛错（属于编程错误）。
 */
export function operands(prop: Prop): readonly [Prop, Prop] {
  if ('and' in prop) return prop.and
  if ('or' in prop) return prop.or
  if ('xor' in prop) return prop.xor
  if ('iff' in prop) return prop.iff
  if ('imp' in prop) return prop.imp
  throw new TypeError('not a binary operator')
}

/** 以同样的联结词把两个操作数重新组装成节点。 */
function combine(prop: Prop, left: Prop, right: Prop): Prop {
  if ('and' in prop) return { and: [left, right] }
  if ('or' in prop) return { or: [left, right] }
  if ('xor' in prop) return { xor: [left, right] }
  if ('iff' in prop) return { iff: [left, right] }
  return { imp: [left, right] }
}

/** 统计表达式节点数，用于展示与调试。 */
export function countNodes(prop: Prop): number {
  if ('not' in prop) return 1 + countNodes(prop.not)
  if ('says' in prop) return 1 + countNodes(prop.says[2])
  if (isBinary(prop)) {
    const [left, right] = operands(prop)
    return 1 + countNodes(left) + countNodes(right)
  }
  return 1
}

/** 把表达式里的 `me` 全部替换为具体的神，得到不含自指的命题。 */
export function ground(prop: Prop, me: GodId): Prop {
  const ref = (candidate: GodRef): GodRef => (candidate === 'me' ? me : candidate)
  if ('role' in prop) return { role: [ref(prop.role[0]), prop.role[1]] }
  if ('not' in prop) return { not: ground(prop.not, me) }
  if ('says' in prop) return { says: [ref(prop.says[0]), prop.says[1], ground(prop.says[2], me)] }
  if (isBinary(prop)) {
    const [left, right] = operands(prop)
    return combine(prop, ground(left, me), ground(right, me))
  }
  return prop
}
