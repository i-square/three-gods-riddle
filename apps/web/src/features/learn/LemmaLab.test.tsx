import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import '@/i18n'
import { LemmaLab } from './LemmaLab'

/** 画面上那两个又大又亮的词：左边是直接问，右边是用引理问。 */
function answers(): [string, string] {
  const words = screen.getAllByTestId('lab-answer').map((element) => element.textContent)
  expect(words).toHaveLength(2)
  return words as [string, string]
}

describe('LemmaLab 引理实验室', () => {
  it('回答只跟着 Q 的真假走：换语言、换神明都改变不了用引理问出来的答案', () => {
    render(<LemmaLab />)

    // 默认：Da 表示「是」，被问的是谎言之神，Q 为真
    // 直接问：祂要把「是」说反成「否」，而「否」正是 Ja；引理问法：Q 为真 → Ja
    expect(answers()).toEqual(['JA', 'JA'])

    // 换一种语言：直接问的答案跟着翻，引理问法的答案纹丝不动
    fireEvent.click(screen.getByRole('button', { name: 'JA = 是' }))
    expect(answers()).toEqual(['DA', 'JA'])

    // 换一位说真话的神：直接问也如实作答，两个答案碰巧一致
    fireEvent.click(screen.getByRole('button', { name: '真理之神' }))
    expect(answers()).toEqual(['JA', 'JA'])

    // Q 变假：两种问法都翻成 Da——说真话的神如实作答，引理问法也仍然只取决于 Q
    fireEvent.click(screen.getByRole('button', { name: 'Q 为假' }))
    expect(answers()).toEqual(['DA', 'DA'])
  })

  it('问到随机之神时回答无从预测，所以给一个「再掷一次」', () => {
    render(<LemmaLab />)
    expect(screen.queryByRole('button', { name: '再掷一次' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '随机之神' }))
    expect(screen.getByRole('button', { name: '再掷一次' })).toBeInTheDocument()
  })
})
