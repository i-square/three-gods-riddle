/**
 * 神谕内核的类型定义。
 *
 * 命题（Prop）是一棵很小的表达式树，足以表达玩家能向神提出的一切"是非问题"：
 * - 关于身份：神 A 是随机之神吗？
 * - 关于语言：「Ja」表示"是"吗？
 * - 关于外部事实：1+1 等于 2 吗？
 * - 嵌套/反事实：如果我问你 Q，你会回答 Ja 吗？（破解谜题的关键问法）
 */

export const GOD_IDS = ['A', 'B', 'C'] as const
export type GodId = (typeof GOD_IDS)[number]

export const ROLES = ['True', 'False', 'Random'] as const
export type Role = (typeof ROLES)[number]

export const WORDS = ['ja', 'da'] as const
export type Word = (typeof WORDS)[number]

export type YesNo = 'yes' | 'no'

/** `me` 指代"被提问的那位神"，求值时解析为具体的神。 */
export type GodRef = GodId | 'me'

/**
 * `says` 里的回答词既可以是具体的声音（ja / da），
 * 也可以是语义上的"是 / 否"（求值时再映射为当前世界里的那个词）。
 */
export type AnswerWord = Word | YesNo

export type Prop =
  | { lit: boolean }
  | { role: [GodRef, Role] }
  | { means: [Word, YesNo] }
  | { not: Prop }
  | { and: [Prop, Prop] }
  | { or: [Prop, Prop] }
  | { xor: [Prop, Prop] }
  | { iff: [Prop, Prop] }
  | { imp: [Prop, Prop] }
  | { says: [GodRef, AnswerWord, Prop] }

export type PropKey = keyof Prop

/** 三值逻辑：null 表示"无法判定"。 */
export type Tri = boolean | null
