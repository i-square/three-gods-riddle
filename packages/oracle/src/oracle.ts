import { evaluate } from './eval'
import type { GodId, Prop, Word } from './types'
import { allWorlds, otherWord, type Rng, type World } from './world'

export type SilenceReason = 'not_yes_no' | 'undetermined'

export type AnswerCause = 'truthful' | 'lie' | 'random_god' | 'indeterminate'

/**
 * 一次提问的结果。
 *
 * - `silence`：神沉默。只在"任何可能世界里都没有确定答案"时发生，
 *   因此沉默与世界真相无关，不会泄漏任何信息；这类提问不计入次数。
 * - `answer`：神吐出一个词。`cause` 说明这个词是怎么来的，仅用于终局复盘。
 */
export type Outcome =
  { kind: 'silence'; reason: SilenceReason } | { kind: 'answer'; word: Word; cause: AnswerCause }

const WORLDS: readonly World[] = allWorlds()

/** 这个问题在至少一种可能局面下有确定答案吗？ */
export function isDecidableSomewhere(prop: Prop, me: GodId): boolean {
  return WORLDS.some((world) => evaluate(prop, world, me) !== null)
}

/**
 * 判定一个词是怎么来的。`respond` 用它决定说什么，复盘时用它解释"为什么是这个字"。
 * 两者共用同一段判断，于是解释永远和实际行为一致。
 */
export function causeOf(prop: Prop, world: World, me: GodId): AnswerCause {
  if (world.roles[me] === 'Random') {
    return 'random_god'
  }
  return evaluate(prop, world, me) === null
    ? 'indeterminate'
    : world.roles[me] === 'True'
      ? 'truthful'
      : 'lie'
}

/**
 * 神的应答算法——整个游戏公平性的基石。
 *
 * 关键约束：玩家的可见行为（沉默 / 吐词）不能因为神的真实身份而不同，
 * 否则"沉默即随机之神"这类侧信道会让谜题失去意义。因此：
 *
 * 1. 哪里都判定不了 → 所有神一律沉默（不计次数）。
 * 2. 随机之神 → 只要问题本身有意义，就随机吐一个词，绝不沉默。
 * 3. 当前局面判定不了（例如问题涉及另一位恰好是随机之神的神）→ 随机吐词，
 *    与其他神的表现在统计上无法区分。
 */
export function respond(prop: Prop | null, world: World, me: GodId, rng: Rng): Outcome {
  if (prop === null) {
    return { kind: 'silence', reason: 'not_yes_no' }
  }
  if (!isDecidableSomewhere(prop, me)) {
    return { kind: 'silence', reason: 'undetermined' }
  }
  const cause = causeOf(prop, world, me)
  if (cause === 'random_god' || cause === 'indeterminate') {
    return { kind: 'answer', word: randomWord(rng), cause }
  }
  // 如实作答：真 → "是"；说谎：真 → "否"
  const truth = evaluate(prop, world, me) === true
  const meansYes = (cause === 'truthful') === truth
  return { kind: 'answer', word: meansYes ? world.yesWord : otherWord(world.yesWord), cause }
}

function randomWord(rng: Rng): Word {
  return rng() < 0.5 ? 'ja' : 'da'
}
