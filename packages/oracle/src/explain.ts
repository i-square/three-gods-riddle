import { evaluate, resolveRef, wouldSay } from './eval'
import type { AnswerCause, Outcome } from './oracle'
import { isBinary, operands } from './parse'
import type { GodId, GodRef, Prop, Tri, Word } from './types'
import type { World } from './world'

export type Locale = 'zh' | 'en'

type Role = 'True' | 'False' | 'Random'

interface Dict {
  litTrue: string
  litFalse: string
  role: Record<Role, string>
  yes: string
  no: string
  truth: Record<'true' | 'false', string>
  duty: Record<'True' | 'False', string>
  reading: string
  verdictTrue: string
  verdictFalse: string
  verdictUnknown: string
  innerTruth: string
  innerUndetermined: string
  saysFact: string
  saysRandom: string
  saysUnknown: string
  cause: Record<AnswerCause, string>
}

const DICT: Record<Locale, Dict> = {
  zh: {
    litTrue: '一个成立的事实',
    litFalse: '一个不成立的事实',
    role: { True: '真理之神', False: '谎言之神', Random: '随机之神' },
    yes: '是',
    no: '否',
    truth: { true: '真', false: '假' },
    duty: { True: '如实作答', False: '必须说反' },
    reading: '神明把问题理解为：{{q}}',
    verdictTrue: '于是整个命题为真。',
    verdictFalse: '于是整个命题为假。',
    verdictUnknown: '这个命题在当前局面下没有确定的真值。',
    innerTruth: '「{{q}}」为{{t}}',
    innerUndetermined: '「{{q}}」无法判定',
    saysFact: '{{g}} 是{{role}}。{{inner}}，{{duty}}，所以会回答「{{w}}」。',
    saysRandom: '{{g}} 是随机之神，回答无从预测，无法判定。',
    saysUnknown: '{{inner}}，无从判定。',
    cause: {
      truthful: '{{g}} 是真理之神，如实作答：回答「{{yesno}}」，也就是「{{word}}」。',
      lie: '{{g}} 是谎言之神，必须说反：回答「{{yesno}}」，也就是「{{word}}」。',
      random_god: '{{g}} 是随机之神——「{{word}}」纯属随机，不携带任何信息。',
      indeterminate: '问题在此局面下无从判定，{{g}} 只得随意吐出一个词：「{{word}}」。',
    },
  },
  en: {
    litTrue: 'a fact that holds',
    litFalse: 'a fact that does not hold',
    role: { True: 'god of Truth', False: 'god of Falsehood', Random: 'god of Randomness' },
    yes: 'yes',
    no: 'no',
    truth: { true: 'true', false: 'false' },
    duty: { True: 'answers truthfully', False: 'must lie' },
    reading: 'The god reads the question as: {{q}}',
    verdictTrue: 'So the whole statement is true.',
    verdictFalse: 'So the whole statement is false.',
    verdictUnknown: 'This statement has no settled truth value in this arrangement.',
    innerTruth: '"{{q}}" is {{t}}',
    innerUndetermined: '"{{q}}" is undetermined',
    saysFact:
      '{{g}} is the {{role}}. {{inner}}, and the {{role}} {{duty}}, so the answer would be "{{w}}".',
    saysRandom: '{{g}} is the god of Randomness, whose answers cannot be predicted.',
    saysUnknown: '{{inner}}, so nothing can be determined.',
    cause: {
      truthful:
        '{{g}} is the god of Truth and answers truthfully: "{{yesno}}", which is "{{word}}".',
      lie: '{{g}} is the god of Falsehood and must lie: "{{yesno}}", which is "{{word}}".',
      random_god:
        '{{g}} is the god of Randomness — "{{word}}" is pure chance and carries no information.',
      indeterminate:
        'The question is undetermined here, so {{g}} just utters a word at random: "{{word}}".',
    },
  },
}

function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => params[key] ?? '')
}

const SHOW_WORD: Record<Word, string> = { ja: 'Ja', da: 'Da' }

function godLabel(god: GodId, locale: Locale): string {
  return locale === 'zh' ? `神 ${god}` : `God ${god}`
}

function quote(text: string, locale: Locale): string {
  return locale === 'zh' ? `「${text}」` : `"${text}"`
}

/** 把命题讲成人话。传入 `me` 时，自指会被替换成具体的神。 */
export function describe(prop: Prop, locale: Locale, me?: GodId): string {
  const dict = DICT[locale]
  const who = (ref: GodRef): string => {
    if (me === undefined && ref === 'me') {
      return locale === 'zh' ? '你' : 'you'
    }
    return godLabel(resolveRef(ref, me ?? 'A'), locale)
  }
  const word = (wanted: Word | 'yes' | 'no'): string =>
    wanted === 'yes' || wanted === 'no' ? dict[wanted] : SHOW_WORD[wanted]
  const wrap = (inner: Prop): string => {
    const text = describe(inner, locale, me)
    return isBinary(inner) ? (locale === 'zh' ? `（${text}）` : `(${text})`) : text
  }

  if ('lit' in prop) return prop.lit ? dict.litTrue : dict.litFalse
  if ('role' in prop) {
    const name = dict.role[prop.role[1]]
    const subject = who(prop.role[0])
    if (locale === 'zh') return `${subject} 是${name}`
    return `${subject} ${me === undefined && prop.role[0] === 'me' ? 'are' : 'is'} the ${name}`
  }
  if ('means' in prop) {
    const shown = SHOW_WORD[prop.means[0]]
    return locale === 'zh'
      ? `「${shown}」表示"${dict[prop.means[1]]}"`
      : `"${shown}" means ${dict[prop.means[1]]}`
  }
  if ('not' in prop) return locale === 'zh' ? `并非 ${wrap(prop.not)}` : `not ${wrap(prop.not)}`
  if ('says' in prop) {
    const [ref, wanted, inner] = prop.says
    const g = who(ref)
    const q = quote(describe(inner, locale, me), locale)
    return locale === 'zh'
      ? `${g}面对${q}时会回答「${word(wanted)}」`
      : `${g} would answer "${word(wanted)}" to ${q}`
  }

  const [left, right] = operands(prop)
  const a = wrap(left)
  const b = wrap(right)
  if ('and' in prop) return locale === 'zh' ? `${a}，并且 ${b}` : `${a} and ${b}`
  if ('or' in prop) return locale === 'zh' ? `${a}，或者 ${b}` : `${a} or ${b}`
  if ('xor' in prop)
    return locale === 'zh' ? `${a} 与 ${b} 中恰好一个成立` : `exactly one of: ${a}, ${b}`
  if ('iff' in prop) return locale === 'zh' ? `${a} 当且仅当 ${b}` : `${a} if and only if ${b}`
  return locale === 'zh' ? `如果 ${a}，那么 ${b}` : `if ${a} then ${b}`
}

export interface ExplainLine {
  kind: 'reading' | 'fact' | 'verdict' | 'conclusion'
  text: string
}

/** 按求值顺序列出所有 `says` 节点（由内向外）。 */
function collectSayNodes(prop: Prop, out: Prop[] = []): Prop[] {
  if ('not' in prop) {
    collectSayNodes(prop.not, out)
  } else if ('says' in prop) {
    collectSayNodes(prop.says[2], out)
    out.push(prop)
  } else if (isBinary(prop)) {
    const [left, right] = operands(prop)
    collectSayNodes(left, out)
    collectSayNodes(right, out)
  }
  return out
}

/** 推演的第一行：神明把问题理解成了什么。沉默的提问也给得出这一行。 */
export function describeReading(prop: Prop, locale: Locale, me: GodId): string {
  return fill(DICT[locale].reading, { q: describe(prop, locale, me) })
}

function triText(value: Tri, locale: Locale): string {
  return value === null ? '' : DICT[locale].truth[value ? 'true' : 'false']
}

/**
 * 生成一问一答的完整推演（仅终局后展示）。
 *
 * 逐行解释神的"内心活动"：问题如何被理解、每个子命题的真值、以及最终为何吐出那个词。
 */
export function explain(
  prop: Prop,
  world: World,
  me: GodId,
  outcome: Extract<Outcome, { kind: 'answer' }>,
  locale: Locale,
): ExplainLine[] {
  const dict = DICT[locale]
  const lines: ExplainLine[] = [{ kind: 'reading', text: describeReading(prop, locale, me) }]

  for (const node of collectSayNodes(prop)) {
    if (!('says' in node)) continue
    const [ref, , inner] = node.says
    const god = resolveRef(ref, me)
    const g = godLabel(god, locale)
    const actual = wouldSay(god, inner, world, me)

    if (actual === null) {
      if (world.roles[god] === 'Random') {
        lines.push({ kind: 'fact', text: fill(dict.saysRandom, { g }) })
      } else {
        lines.push({
          kind: 'fact',
          text: fill(dict.saysUnknown, {
            inner: fill(dict.innerUndetermined, { q: describe(inner, locale, me) }),
          }),
        })
      }
      continue
    }

    lines.push({
      kind: 'fact',
      text: fill(dict.saysFact, {
        g,
        role: dict.role[world.roles[god]],
        inner: fill(dict.innerTruth, {
          q: describe(inner, locale, me),
          t: triText(evaluate(inner, world, me), locale),
        }),
        duty: dict.duty[world.roles[god] === 'True' ? 'True' : 'False'],
        w: SHOW_WORD[actual],
      }),
    })
  }

  const truth = evaluate(prop, world, me)
  lines.push({
    kind: 'verdict',
    text: truth === null ? dict.verdictUnknown : truth ? dict.verdictTrue : dict.verdictFalse,
  })

  const params: Record<string, string> = { g: godLabel(me, locale), word: SHOW_WORD[outcome.word] }
  if (outcome.cause === 'truthful' || outcome.cause === 'lie') {
    params.yesno = outcome.word === world.yesWord ? dict.yes : dict.no
  }
  lines.push({ kind: 'conclusion', text: fill(dict.cause[outcome.cause], params) })
  return lines
}
