import { describe, expect, it } from 'vitest'
import { evaluate } from './eval'
import { describe as describeProp, explain } from './explain'
import { mockParse } from './mock'
import { isDecidableSomewhere, respond } from './oracle'
import { assertProp, countNodes, ground, parseNode } from './parse'
import { buildParseMessages, PARSE_EXAMPLES, readParserReply } from './prompt'
import { GOD_IDS, type GodId, type Prop, type Role } from './types'
import { allWorlds, createWorld, type Rng, type World } from './world'

const P = (value: unknown): Prop => assertProp(value)

const fixed: Rng = () => 0
const alwaysJa: Rng = () => 0
const alwaysDa: Rng = () => 0.999

describe('parseNode', () => {
  it('规范化别名、大小写与空白', () => {
    expect(parseNode({ role: [' a ', 'Liar'] })).toEqual({
      ok: true,
      prop: { role: ['A', 'False'] },
    })
    expect(parseNode({ means: ['JA', 'No'] })).toEqual({ ok: true, prop: { means: ['ja', 'no'] } })
    expect(parseNode({ says: ['you', 'YES', { lit: true }] })).toEqual({
      ok: true,
      prop: { says: ['me', 'yes', { lit: true }] },
    })
  })

  it('容忍 note 之类的附加键，但拒绝多个运算符', () => {
    expect(parseNode({ role: ['B', 'Random'], note: 'x' }).ok).toBe(true)
    expect(parseNode({ role: ['B', 'Random'], lit: true })).toMatchObject({ ok: false })
    expect(parseNode({})).toMatchObject({ ok: false })
  })

  it('对非法输入给出可操作的错误信息', () => {
    expect(parseNode({ role: ['B'] })).toMatchObject({
      ok: false,
      error: expect.stringContaining('role'),
    })
    expect(parseNode({ role: ['D', 'Random'] })).toMatchObject({ ok: false })
    expect(parseNode({ lit: 'yes' })).toMatchObject({ ok: false })
    expect(parseNode({ says: ['me', 'ja'] })).toMatchObject({ ok: false })
    expect(parseNode({ and: [{ lit: true }] })).toMatchObject({ ok: false })
    expect(parseNode({ maybe: 1 })).toMatchObject({
      ok: false,
      error: expect.stringContaining('unknown operator'),
    })
  })

  it('限制嵌套深度与节点数', () => {
    let deep: unknown = { lit: true }
    for (let i = 0; i < 9; i += 1) deep = { not: deep }
    expect(parseNode(deep).ok).toBe(false)

    const wide = Array.from({ length: 50 }, () => ({ lit: true }))
    const [first, ...rest] = wide
    const tree = rest.reduce<unknown>((acc, node) => ({ and: [acc, node] }), first)
    expect(parseNode(tree).ok).toBe(false)
  })

  it('ground 替换自指，countNodes 统计节点', () => {
    const prop = P({ says: ['me', 'ja', { role: ['me', 'True'] }] })
    expect(ground(prop, 'C')).toEqual({ says: ['C', 'ja', { role: ['C', 'True'] }] })
    expect(ground(prop, 'C')).toEqual(ground(ground(prop, 'C'), 'A'))
    expect(countNodes(prop)).toBe(2)
    expect(countNodes(P({ iff: [{ lit: true }, { not: { lit: false } }] }))).toBe(4)
  })
})

describe('evaluate（三值逻辑）', () => {
  const world: World = { roles: { A: 'True', B: 'False', C: 'Random' }, yesWord: 'da' }

  it('身份、语言与字面量', () => {
    expect(evaluate(P({ role: ['A', 'True'] }), world, 'B')).toBe(true)
    expect(evaluate(P({ role: ['me', 'False'] }), world, 'B')).toBe(true)
    expect(evaluate(P({ role: ['C', 'Random'] }), world, 'B')).toBe(true)
    expect(evaluate(P({ means: ['da', 'yes'] }), world, 'B')).toBe(true)
    expect(evaluate(P({ means: ['ja', 'no'] }), world, 'B')).toBe(true)
    expect(evaluate(P({ means: ['ja', 'yes'] }), world, 'B')).toBe(false)
    expect(evaluate(P({ lit: false }), world, 'B')).toBe(false)
  })

  it('联结词遵循 Kleenne 强三值逻辑', () => {
    const n = P({ role: ['C', 'Random'] }) // 恒真
    const f = P({ lit: false })
    const unknown = P({ says: ['C', 'ja', { lit: true }] }) // 随机之神 → 无法判定
    expect(evaluate(P({ and: [f, unknown] }), world, 'A')).toBe(false)
    expect(evaluate(P({ and: [n, unknown] }), world, 'A')).toBeNull()
    expect(evaluate(P({ or: [n, unknown] }), world, 'A')).toBe(true)
    expect(evaluate(P({ or: [f, unknown] }), world, 'A')).toBeNull()
    expect(evaluate(P({ not: unknown }), world, 'A')).toBeNull()
    expect(evaluate(P({ xor: [n, f] }), world, 'A')).toBe(true)
    expect(evaluate(P({ xor: [n, unknown] }), world, 'A')).toBeNull()
    expect(evaluate(P({ iff: [n, P({ lit: true })] }), world, 'A')).toBe(true)
    expect(evaluate(P({ iff: [unknown, unknown] }), world, 'A')).toBeNull()
    expect(evaluate(P({ imp: [f, unknown] }), world, 'A')).toBe(true)
    expect(evaluate(P({ imp: [n, unknown] }), world, 'A')).toBeNull()
    expect(evaluate(P({ imp: [n, f] }), world, 'A')).toBe(false)
  })

  it('says 刻画非随机之神的行为，对随机之神返回无法判定', () => {
    // A 是真理之神：面对真命题会回答 da（"是"）
    expect(evaluate(P({ says: ['A', 'da', { lit: true }] }), world, 'B')).toBe(true)
    expect(evaluate(P({ says: ['A', 'ja', { lit: true }] }), world, 'B')).toBe(false)
    // B 是谎言之神：面对真命题会撒谎说 ja（"否"）
    expect(evaluate(P({ says: ['B', 'ja', { lit: true }] }), world, 'A')).toBe(true)
    expect(evaluate(P({ says: ['B', 'yes', { lit: true }] }), world, 'A')).toBe(false)
    expect(evaluate(P({ says: ['C', 'ja', { lit: true }] }), world, 'A')).toBeNull()
  })
})

describe('respond（应答算法）', () => {
  const CLEAN_INNER: ReadonlyArray<Prop> = [
    { lit: true },
    { lit: false },
    { role: ['A', 'True'] },
    { role: ['A', 'Random'] },
    { role: ['B', 'False'] },
    { role: ['C', 'Random'] },
    { means: ['ja', 'yes'] },
    { means: ['da', 'no'] },
    { not: { role: ['B', 'Random'] } },
  ]

  it('嵌入问法引理：非随机之神回答 ja 当且仅当内层命题为真，与语言含义无关', () => {
    for (const world of allWorlds()) {
      for (const god of GOD_IDS) {
        if (world.roles[god] === 'Random') continue
        for (const inner of CLEAN_INNER) {
          const expected = evaluate(inner, world, god)
          const viaJa = respond(P({ says: ['me', 'ja', inner] }), world, god, fixed)
          const viaDa = respond(P({ says: ['me', 'da', inner] }), world, god, fixed)
          expect(viaJa).toEqual({
            kind: 'answer',
            word: expected ? 'ja' : 'da',
            cause: world.roles[god] === 'True' ? 'truthful' : 'lie',
          })
          expect(viaDa).toMatchObject({ kind: 'answer', word: expected ? 'da' : 'ja' })
        }
      }
    }
  })

  it('真理之神如实、谎言之神说反', () => {
    for (const world of allWorlds()) {
      const truth = P({ role: ['A', 'Random'] })
      for (const god of GOD_IDS) {
        const outcome = respond(truth, world, god, fixed)
        if (outcome.kind !== 'answer') throw new Error('expected an answer')
        const value = evaluate(truth, world, god)
        if (world.roles[god] === 'True') {
          expect(outcome.word).toBe(value ? world.yesWord : world.yesWord === 'ja' ? 'da' : 'ja')
        } else if (world.roles[god] === 'False') {
          expect(outcome.word).toBe(value ? (world.yesWord === 'ja' ? 'da' : 'ja') : world.yesWord)
        }
      }
    }
  })

  it('沉默与否只取决于问题本身，与被问者的身份无关（无侧信道）', () => {
    const sample: ReadonlyArray<Prop | null> = [
      null,
      { lit: true },
      { role: ['me', 'Random'] },
      { says: ['me', 'ja', { role: ['A', 'Random'] }] },
      { says: ['A', 'ja', { lit: true }] },
      { and: [{ says: ['A', 'ja', { lit: true }] }, { says: ['B', 'ja', { lit: true }] }] },
      { iff: [{ says: ['A', 'ja', { lit: true }] }, { says: ['B', 'ja', { lit: true }] }] },
      { says: ['me', 'yes', { says: ['C', 'ja', { role: ['me', 'False'] }] }] },
    ]
    for (const prop of sample) {
      for (const world of allWorlds()) {
        for (const god of GOD_IDS) {
          const outcome = respond(prop, world, god, fixed)
          const decidable = prop !== null && isDecidableSomewhere(prop, god)
          if (prop === null) {
            expect(outcome).toEqual({ kind: 'silence', reason: 'not_yes_no' })
          } else if (!decidable) {
            expect(outcome).toEqual({ kind: 'silence', reason: 'undetermined' })
          } else {
            expect(outcome.kind).toBe('answer')
          }
        }
      }
    }
  })

  it('随机之神对有意义的问题永远吐词，绝不沉默', () => {
    for (const world of allWorlds()) {
      for (const prop of CLEAN_INNER) {
        for (const rng of [alwaysJa, alwaysDa]) {
          const randomGod = GOD_IDS.find((god) => world.roles[god] === 'Random')
          if (!randomGod) throw new Error('no random god')
          expect(respond(P({ says: ['me', 'ja', prop] }), world, randomGod, rng)).toEqual({
            kind: 'answer',
            word: rng === alwaysJa ? 'ja' : 'da',
            cause: 'random_god',
          })
        }
      }
    }
  })

  it('当前局面无法判定（但别处可以）时随机吐词且计入次数', () => {
    // 世界 A=False：问 A "B 会回答 ja 吗"，而 B 恰是随机之神
    const world: World = { roles: { A: 'False', B: 'Random', C: 'True' }, yesWord: 'ja' }
    const outcome = respond(P({ says: ['B', 'ja', { lit: true }] }), world, 'A', alwaysDa)
    expect(outcome).toEqual({ kind: 'answer', word: 'da', cause: 'indeterminate' })
  })

  it('经典三问解法在全部 12 种局面下都能破解谜题', () => {
    for (const world of allWorlds()) {
      for (const seed of [0, 1, 2, 3]) {
        let calls = 0
        const rng: Rng = () => {
          calls += 1
          return ((calls * 2654435761 + seed * 97) % 1000) / 1000
        }
        const ask = (god: GodId, inner: Prop): 'ja' | 'da' => {
          const outcome = respond(P({ says: ['me', 'ja', inner] }), world, god, rng)
          if (outcome.kind !== 'answer') throw new Error('gods must answer counterfactuals')
          return outcome.word
        }

        // Q1 → B：A 是随机之神吗？
        const q1 = ask('B', P({ role: ['A', 'Random'] }))
        const x: GodId = q1 === 'ja' ? 'C' : 'A' // X 一定不是随机之神
        const z: GodId = x === 'C' ? 'A' : 'C'
        // Q2 → X：B 是随机之神吗？
        const q2 = ask(x, P({ role: ['B', 'Random'] }))
        // Q3 → X
        const guess: Partial<Record<GodId, Role>> = {}
        if (q2 === 'ja') {
          guess.B = 'Random'
          Object.assign(
            guess,
            ask(x, P({ role: ['me', 'False'] })) === 'ja'
              ? { [x]: 'False', [z]: 'True' }
              : { [x]: 'True', [z]: 'False' },
          )
        } else {
          guess[z] = 'Random'
          Object.assign(
            guess,
            ask(x, P({ role: ['B', 'True'] })) === 'ja'
              ? { B: 'True', [x]: 'False' }
              : { B: 'False', [x]: 'True' },
          )
        }
        expect(guess).toEqual(world.roles)
      }
    }
  })
})

describe('explain / describe', () => {
  const world: World = { roles: { A: 'False', B: 'Random', C: 'True' }, yesWord: 'ja' }
  const prop = P({ says: ['me', 'ja', { role: ['A', 'Random'] }] })
  const linesFor = (god: GodId, locale: 'zh' | 'en') => {
    const outcome = respond(prop, world, god, fixed)
    if (outcome.kind !== 'answer') throw new Error('expected an answer')
    return { outcome, lines: explain(prop, world, god, outcome, locale) }
  }

  it('生成"理解 → 事实 → 判定 → 结论"四段推演（真理之神）', () => {
    const { outcome, lines } = linesFor('C', 'zh')
    expect(outcome).toEqual({ kind: 'answer', word: 'da', cause: 'truthful' })
    expect(lines.map((line) => line.kind)).toEqual(['reading', 'fact', 'verdict', 'conclusion'])
    expect(lines.map((line) => line.text)).toEqual([
      '神明把问题理解为：神 C面对「神 A 是随机之神」时会回答「Ja」',
      '神 C 是真理之神。「神 A 是随机之神」为假，如实作答，所以会回答「Da」。',
      '于是整个命题为假。',
      '神 C 是真理之神，如实作答：回答「否」，也就是「Da」。',
    ])
  })

  it('同一个问题问谎言之神：推演不同，答案却相同（嵌入问法引理）', () => {
    const { outcome, lines } = linesFor('A', 'zh')
    expect(outcome).toEqual({ kind: 'answer', word: 'da', cause: 'lie' })
    expect(lines.map((line) => line.text)).toEqual([
      '神明把问题理解为：神 A面对「神 A 是随机之神」时会回答「Ja」',
      '神 A 是谎言之神。「神 A 是随机之神」为假，必须说反，所以会回答「Ja」。',
      '于是整个命题为真。',
      '神 A 是谎言之神，必须说反：回答「否」，也就是「Da」。',
    ])
  })

  it('嵌套 says 由内向外逐层解释', () => {
    const nested = P({ says: ['me', 'ja', { says: ['A', 'ja', { lit: true }] }] })
    const result = respond(nested, world, 'C', fixed)
    if (result.kind !== 'answer') throw new Error('expected an answer')
    const lines = explain(nested, world, 'C', result, 'en')
    expect(lines.filter((line) => line.kind === 'fact')).toHaveLength(2)
    expect(lines[1]?.text).toContain('God A is the god of Falsehood.')
    expect(lines.at(-1)?.text).toContain('God C is the god of Truth')
  })

  it('对随机之神的回答给出"纯属随机"的结论', () => {
    const result = respond(P({ role: ['A', 'Random'] }), world, 'B', alwaysDa)
    if (result.kind !== 'answer') throw new Error('expected an answer')
    expect(explain(P({ role: ['A', 'Random'] }), world, 'B', result, 'zh').at(-1)?.text).toBe(
      '神 B 是随机之神——「Da」纯属随机，不携带任何信息。',
    )
  })

  it('中英文描述覆盖所有节点类型', () => {
    const cases: ReadonlyArray<readonly [Prop, string, string]> = [
      [{ lit: true }, '一个成立的事实', 'a fact that holds'],
      [{ role: ['B', 'Random'] }, '神 B 是随机之神', 'God B is the god of Randomness'],
      [{ role: ['me', 'True'] }, '你 是真理之神', 'you are the god of Truth'],
      [{ means: ['da', 'no'] }, '「Da」表示"否"', '"Da" means no'],
      [{ not: { lit: false } }, '并非 一个不成立的事实', 'not a fact that does not hold'],
      [
        { says: ['me', 'ja', { role: ['A', 'True'] }] },
        '你面对「神 A 是真理之神」时会回答「Ja」',
        'you would answer "Ja" to "God A is the god of Truth"',
      ],
      [
        { says: ['C', 'yes', { lit: true }] },
        '神 C面对「一个成立的事实」时会回答「是」',
        'God C would answer "yes" to "a fact that holds"',
      ],
      [
        { and: [{ lit: true }, { or: [{ lit: false }, { not: { lit: true } }] }] },
        '一个成立的事实，并且 （一个不成立的事实，或者 并非 一个成立的事实）',
        'a fact that holds and (a fact that does not hold or not a fact that holds)',
      ],
      [
        { xor: [{ lit: true }, { iff: [{ lit: true }, { lit: false }] }] },
        '一个成立的事实 与 （一个成立的事实 当且仅当 一个不成立的事实） 中恰好一个成立',
        'exactly one of: a fact that holds, (a fact that holds if and only if a fact that does not hold)',
      ],
      [
        { imp: [{ lit: false }, { lit: false }] },
        '如果 一个不成立的事实，那么 一个不成立的事实',
        'if a fact that does not hold then a fact that does not hold',
      ],
    ]
    for (const [node, zh, en] of cases) {
      expect(describeProp(node, 'zh')).toBe(zh)
      expect(describeProp(node, 'en')).toBe(en)
    }
    expect(describeProp(P({ role: ['me', 'True'] }), 'zh', 'C')).toBe('神 C 是真理之神')
    expect(describeProp(P({ says: ['me', 'ja', { lit: true }] }), 'en', 'C')).toBe(
      'God C would answer "Ja" to "a fact that holds"',
    )
  })
})

describe('readParserReply', () => {
  it('容忍代码块与前后缀文字', () => {
    expect(readParserReply('```json\n{"p":{"role":["me","True"]}}\n```')).toEqual({
      ok: true,
      prop: { role: ['me', 'True'] },
    })
    expect(readParserReply('Sure! {"p":null} Hope it helps.')).toEqual({ ok: true, prop: null })
  })

  it('拒绝非法回复并说明原因', () => {
    expect(readParserReply('no json here')).toMatchObject({ ok: false, error: 'not_json' })
    expect(readParserReply('{"p": }')).toMatchObject({ ok: false, error: 'not_json' })
    expect(readParserReply('{"q":1}')).toMatchObject({ ok: false, error: 'no_root' })
    expect(readParserReply('{"p":{"role":["Z","Random"]}}')).toMatchObject({
      ok: false,
      error: 'no_root',
    })
  })
})

describe('buildParseMessages', () => {
  it('包含系统提示、全部示范与玩家问题', () => {
    const messages = buildParseMessages('Is A True?')
    expect(messages[0]?.role).toBe('system')
    expect(messages).toHaveLength(1 + PARSE_EXAMPLES.length * 2 + 1)
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'Is A True?' })
  })

  it('重试时附带上一轮输出与纠错反馈', () => {
    const messages = buildParseMessages(
      'Is A True?',
      '{"p":{"role":["Z","True"]}}',
      'role[0]: expected "A" | "B" | "C" | "me"',
    )
    expect(messages.at(-2)?.role).toBe('assistant')
    expect(messages.at(-1)?.content).toContain('role[0]: expected')
  })
})

describe('mockParse', () => {
  it('识别嵌入问法与直接问法', () => {
    expect(mockParse('如果我问你「A 是随机之神吗」，你会回答 Ja 吗？')).toEqual({
      says: ['me', 'ja', { role: ['A', 'Random'] }],
    })
    expect(mockParse("If I asked you 'Is B Random?', would you say ja?")).toEqual({
      says: ['me', 'ja', { role: ['B', 'Random'] }],
    })
    expect(mockParse('B 是说谎的神吗？')).toEqual({ role: ['B', 'False'] })
    expect(mockParse('Ja 表示"是"吗？')).toEqual({ means: ['ja', 'yes'] })
    expect(mockParse('你叫什么名字？')).toBeNull()
  })
})

describe('createWorld', () => {
  it('总是生成合法排列', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const roles = createWorld(() => seed / 50).roles
      expect([...Object.values(roles)].sort()).toEqual(['False', 'Random', 'True'])
    }
  })
})
