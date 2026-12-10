import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { FinishedGameDetail, MoveWithReading } from '@three-gods/shared'
import '@/i18n'
import { useSceneStore } from '@/three/sceneStore'
import { Transcript } from './Transcript'
import { TruthBoard } from './TruthBoard'

/** 一局已经结束的对局：A 真理、B 谎言、C 随机；Ja 表示「是」。 */
const GAME: FinishedGameDetail = {
  id: 3,
  status: 'won',
  maxQuestions: 3,
  questionsUsed: 2,
  hintsUsed: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  finishedAt: '2026-01-01T00:10:00.000Z',
  identities: { A: 'True', B: 'False', C: 'Random' },
  language: { yes: 'ja', no: 'da' },
  verdict: { A: 'True', B: 'False', C: 'Random' },
  moves: [
    {
      seq: 1,
      god: 'A',
      question: '如果我问你「B 是随机之神吗」，你会回答 Ja 吗？',
      answer: 'da',
      consumed: true,
      reading: { says: ['me', 'ja', { role: ['B', 'Random'] }] },
    },
    {
      seq: 2,
      god: 'C',
      question: '你是随机之神吗？',
      answer: 'ja',
      consumed: true,
      reading: { says: ['me', 'yes', { role: ['me', 'Random'] }] },
    },
  ] satisfies MoveWithReading[],
}

describe('Transcript 逐步推演', () => {
  it('每一问都讲清楚：神明如何理解、为什么吐出那个词', () => {
    render(<Transcript game={GAME} />)

    // 第一问：真理之神用引理问法回答「B 是随机之神吗」——命题为假，所以是 Da
    expect(
      screen.getByText('神明把问题理解为：神 A面对「神 B 是随机之神」时会回答「Ja」'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('神 A 是真理之神。「神 B 是随机之神」为假，如实作答，所以会回答「Da」。'),
    ).toBeInTheDocument()
    expect(screen.getByText('于是整个命题为假。')).toBeInTheDocument()
    expect(
      screen.getByText('神 A 是真理之神，如实作答：回答「否」，也就是「Da」。'),
    ).toBeInTheDocument()

    // 第二问问到了随机之神：明说那个词纯属随机
    expect(
      screen.getByText('神 C 是随机之神——「Ja」纯属随机，不携带任何信息。'),
    ).toBeInTheDocument()
  })

  it('这一局一个问题都没问过', () => {
    render(<Transcript game={{ ...GAME, moves: [] }} />)
    expect(screen.getByText('这一局没有提问。')).toBeInTheDocument()
  })

  it('沉默的提问给出原因；旧版神殿留下的记录则说明无从推演', () => {
    render(
      <Transcript
        game={{
          ...GAME,
          moves: [
            {
              seq: 1,
              god: 'B',
              question: '明天会下雨吗？',
              answer: 'silence',
              reason: 'not_yes_no',
              consumed: false,
              reading: null,
            },
            {
              seq: 2,
              god: 'B',
              question: 'B 是 Random 吗？',
              answer: 'ja',
              consumed: true,
              reading: null,
            },
          ],
        }}
      />,
    )
    expect(screen.getByText('神明沉默了。祂只回应有确定答案的是非问题。')).toBeInTheDocument()
    expect(screen.getByText('这一局来自旧版神殿，没有留下可供推演的记录。')).toBeInTheDocument()
  })

  it('「重看神谕」让对应的那位神在场景里再开口一次', () => {
    render(<Transcript game={GAME} />)
    fireEvent.click(screen.getAllByRole('button', { name: '重看神谕' })[1] as HTMLElement)
    expect(useSceneStore.getState().speak).toMatchObject({ god: 'C', word: 'ja' })
  })
})

describe('TruthBoard 三神真身', () => {
  const card = (god: 'A' | 'B' | 'C'): HTMLElement => {
    const element = document.querySelector<HTMLElement>(`[data-god="${god}"]`)
    if (!element) {
      throw new Error(`没有找到神 ${god} 的真相卡`)
    }
    return element
  }

  it('列出三神的身份与两个词的含义，并标出玩家判对了哪些', () => {
    render(
      <TruthBoard
        identities={GAME.identities}
        language={GAME.language}
        verdict={{ A: 'True', B: 'Random', C: 'False' }}
      />,
    )

    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByText('JA')).toBeInTheDocument()
    expect(screen.getByText('DA')).toBeInTheDocument()

    // 神 A 判对了；神 B 被判成随机之神、神 C 被判成谎言之神，都判错了
    expect(within(card('A')).getByText('判对了 ·')).toBeInTheDocument()
    expect(within(card('B')).getByText('判错了 ·')).toBeInTheDocument()
    expect(within(card('B')).getByText('随机之神')).toBeInTheDocument()
    expect(within(card('C')).getByText('判错了 ·')).toBeInTheDocument()
    expect(within(card('C')).getByText('谎言之神')).toBeInTheDocument()
  })

  it('中辍的对局没有判决，只公开真相', () => {
    render(<TruthBoard identities={GAME.identities} language={GAME.language} verdict={null} />)
    expect(screen.queryByText(/判对|判错/)).toBeNull()
    expect(screen.getByText('真理之神')).toBeInTheDocument()
    expect(screen.getByText('谎言之神')).toBeInTheDocument()
    expect(screen.getByText('随机之神')).toBeInTheDocument()
  })
})
