import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { useGameStore } from '@/state/gameStore'
import { VerdictPanel } from './VerdictPanel'

type RoleLabel = '真理之神' | '谎言之神' | '随机之神'

/** 第几位神的哪一种身份（神与身份都按 A、B、C 与真理、谎言、随机的顺序排列）。 */
function choice(god: number, role: RoleLabel): HTMLElement {
  return screen.getAllByRole('button', { name: new RegExp(role) })[god] as HTMLElement
}

describe('VerdictPanel 最终判决', () => {
  const submitVerdict = vi.fn()

  beforeEach(() => {
    submitVerdict.mockReset()
    useGameStore.setState({ phase: 'verdict', busy: false, submitVerdict, leaveVerdict: vi.fn() })
  })

  it('没选齐之前不能宣判', () => {
    render(<VerdictPanel />)
    expect(screen.getByRole('button', { name: '宣判' })).toBeDisabled()
  })

  it('一种身份只能给一位神：被占用的选项立即变灰', () => {
    render(<VerdictPanel />)
    fireEvent.click(choice(0, '真理之神'))
    expect(choice(0, '真理之神')).toHaveAttribute('aria-pressed', 'true')
    expect(choice(1, '真理之神')).toBeDisabled()
    expect(choice(2, '真理之神')).toBeDisabled()
    // 其余身份仍然可选
    expect(choice(1, '谎言之神')).toBeEnabled()

    // 再点一次取消，身份随之释放
    fireEvent.click(choice(0, '真理之神'))
    expect(choice(1, '真理之神')).toBeEnabled()
  })

  it('选齐三种身份后宣判，提交的正是所选的指派', () => {
    render(<VerdictPanel />)
    fireEvent.click(choice(0, '真理之神'))
    fireEvent.click(choice(1, '谎言之神'))
    fireEvent.click(choice(2, '随机之神'))

    const submit = screen.getByRole('button', { name: '宣判' })
    expect(submit).toBeEnabled()
    fireEvent.click(submit)

    expect(submitVerdict).toHaveBeenCalledOnce()
    expect(submitVerdict).toHaveBeenCalledWith({ A: 'True', B: 'False', C: 'Random' })
  })
})
