import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// 必须在任何界面模块被加载之前定下语言：界面的语言在初始化时读一次，之后就不再变。
// jsdom 报告的浏览器语言是 en-US，这里固定成中文，断言里的文案才有确定的结果。
localStorage.setItem('three-gods:locale', 'zh')

// jsdom 没有 matchMedia。界面靠它判断"减少动态效果"，这里补一个最小的实现（默认全部不匹配）。
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn((query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })),
})

afterEach(() => {
  cleanup()
})
