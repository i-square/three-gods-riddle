import type { GodId, GodRef, Prop, Role, Word, YesNo } from './types'

/**
 * 本地"影子解析器"：用正则识别最常见的几种问法。
 *
 * 只在两种场合使用：没有配置 LLM 时的降级运行，以及自动化测试。
 * 它刻意做得很笨——认不出的问题一律返回 null（沉默），绝不猜测。
 */

const ROLE_PATTERNS: ReadonlyArray<readonly [RegExp, Role]> = [
  [/(?:真话|真理|诚实|truth)/i, 'True'],
  [/(?:假话|谎言|说谎|liar|false)/i, 'False'],
  [/(?:随机|random)/i, 'Random'],
]

function findGod(text: string): GodRef | null {
  const letter = text.match(/\b([abc])\b/i) ?? text.match(/([abc])\s*(?:神|号)/i)
  if (letter?.[1]) {
    const id = letter[1].toUpperCase()
    if (id === 'A' || id === 'B' || id === 'C') {
      return id satisfies GodId
    }
  }
  return /你|您|\byou\b/i.test(text) ? 'me' : null
}

/** 识别内层问题：身份 / 语言 / 恒真事实，其余返回 null。 */
export function mockParseInner(text: string): Prop | null {
  const normalized = text.trim().replace(/[?？。.!！]+$/g, '')
  const word = normalized.match(/ja|da/i)?.[0].toLowerCase()
  if (word && /表示|意思|mean/i.test(normalized)) {
    const meaning: YesNo = /否|不是|\bno\b/i.test(normalized.replace(/ja|da/gi, '')) ? 'no' : 'yes'
    return { means: [word === 'ja' ? 'ja' : 'da', meaning] }
  }
  const role = ROLE_PATTERNS.find(([pattern]) => pattern.test(normalized))
  const god = findGod(normalized)
  if (role && god) {
    return { role: [god, role[1]] }
  }
  if (
    /(?:1\s*\+\s*1\s*=\s*2|一加一等于二|2\s*\+\s*2\s*=\s*4|天空.{0,3}蓝|sky is blue)/i.test(
      normalized,
    )
  ) {
    return { lit: true }
  }
  return null
}

const EMBEDDED_ZH =
  /^(?:如果|若|假如)?\s*我?\s*问(?:你|您)\s*[「“"'『]?\s*(.+?)\s*[」”"'』]?\s*[，,]?\s*(?:你|您)?\s*(?:会|将|能)?(?:回答|说|答|用)?\s*[「"']?\s*(ja|da)\s*[」"']?\s*吗?\s*[?？]?$/i
const EMBEDDED_EN =
  /^if i asked you\s+["']?(.+?)["']?\s*,\s*would you (?:say|answer)\s+(ja|da)\s*[?？]?$/i

/** 识别完整问题：嵌入问法 → `says`，否则交给 `mockParseInner`。 */
export function mockParse(question: string): Prop | null {
  const text = question.trim()
  const embedded = text.match(EMBEDDED_ZH) ?? text.match(EMBEDDED_EN)
  if (embedded) {
    const inner = mockParseInner(embedded[1] ?? '')
    const word = (embedded[2] ?? '').toLowerCase()
    if (inner && (word === 'ja' || word === 'da')) {
      return { says: ['me', word satisfies Word, inner] }
    }
  }
  return mockParseInner(text)
}
