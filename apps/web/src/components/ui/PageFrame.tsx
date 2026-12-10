import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { audio } from '@/audio/engine'

interface PageFrameProps {
  kicker?: ReactNode
  title: ReactNode
  /** 右上角的操作，通常是一个返回链接。 */
  action?: ReactNode
  children: ReactNode
}

/**
 * 盖在神殿之上的整页内容：一层暗幕保证可读，中间是一栏限宽、可滚动的正文。
 */
export function PageFrame({ kicker, title, action, children }: PageFrameProps) {
  return (
    <div className="relative z-10 h-dvh overflow-y-auto">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-ink-950/75" aria-hidden="true" />
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-20 sm:px-6">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="animate-fade-up">
            {kicker && <p className="kicker mb-2">{kicker}</p>}
            <h1 className="title-display text-3xl sm:text-4xl">{title}</h1>
          </div>
          {action}
        </header>
        {children}
      </main>
    </div>
  )
}

/** 返回上一级页面的链接，样式与幽灵按钮一致。 */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="btn btn-ghost" onClick={() => audio.ui()}>
      <ArrowLeft className="size-4" aria-hidden="true" />
      {children}
    </Link>
  )
}
