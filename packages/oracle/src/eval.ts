import type { AnswerWord, GodId, GodRef, Prop, Tri, Word } from './types'
import { otherWord, type World } from './world'

export function resolveRef(ref: GodRef, me: GodId): GodId {
  return ref === 'me' ? me : ref
}

/** 把"回答词"落成当前世界里的具体声音：ja/da 原样保留，yes/no 映射为对应的词。 */
export function wordFor(wanted: AnswerWord, world: World): Word {
  if (wanted === 'ja' || wanted === 'da') {
    return wanted
  }
  return wanted === 'yes' ? world.yesWord : otherWord(world.yesWord)
}

/**
 * 一位神面对问题 `question` 会吐出哪个词。
 *
 * 真理之神如实回答，谎言之神说反；随机之神的回答无从预测，返回 null。
 * 问题本身无法判定时同样返回 null。
 */
export function wouldSay(god: GodId, question: Prop, world: World, me: GodId): Word | null {
  const role = world.roles[god]
  if (role === 'Random') {
    return null
  }
  const truth = evaluate(question, world, me)
  if (truth === null) {
    return null
  }
  const meansYes = role === 'True' ? truth : !truth
  return meansYes ? world.yesWord : otherWord(world.yesWord)
}

/**
 * 求命题的真值（Kleene 强三值逻辑：任何"无法判定"的成分都会向外传播，
 * 除非联结词本身已经足以定夺，例如 `false and null = false`）。
 */
export function evaluate(prop: Prop, world: World, me: GodId): Tri {
  if ('lit' in prop) {
    return prop.lit
  }
  if ('role' in prop) {
    return world.roles[resolveRef(prop.role[0], me)] === prop.role[1]
  }
  if ('means' in prop) {
    return (prop.means[0] === world.yesWord) === (prop.means[1] === 'yes')
  }
  if ('not' in prop) {
    const inner = evaluate(prop.not, world, me)
    return inner === null ? null : !inner
  }
  if ('says' in prop) {
    const [ref, wanted, question] = prop.says
    const god = resolveRef(ref, me)
    const actual = wouldSay(god, question, world, me)
    if (actual === null) {
      return null
    }
    return actual === wordFor(wanted, world)
  }
  if ('and' in prop) {
    return triAnd(evaluate(prop.and[0], world, me), evaluate(prop.and[1], world, me))
  }
  if ('or' in prop) {
    return triOr(evaluate(prop.or[0], world, me), evaluate(prop.or[1], world, me))
  }
  if ('xor' in prop) {
    return triEqual(evaluate(prop.xor[0], world, me), evaluate(prop.xor[1], world, me), true)
  }
  if ('iff' in prop) {
    return triEqual(evaluate(prop.iff[0], world, me), evaluate(prop.iff[1], world, me), false)
  }
  const premise = evaluate(prop.imp[0], world, me)
  if (premise === false) {
    return true
  }
  const conclusion = evaluate(prop.imp[1], world, me)
  if (conclusion === true) {
    return true
  }
  if (premise === null || conclusion === null) {
    return null
  }
  return false
}

function triAnd(a: Tri, b: Tri): Tri {
  if (a === false || b === false) {
    return false
  }
  if (a === null || b === null) {
    return null
  }
  return true
}

function triOr(a: Tri, b: Tri): Tri {
  if (a === true || b === true) {
    return true
  }
  if (a === null || b === null) {
    return null
  }
  return false
}

function triEqual(a: Tri, b: Tri, negate: boolean): Tri {
  if (a === null || b === null) {
    return null
  }
  return (a === b) !== negate
}
