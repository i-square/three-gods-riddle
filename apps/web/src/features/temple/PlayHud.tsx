import { Lightbulb, MessagesSquare, Send, X } from 'lucide-react'
import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { GOD_IDS } from '@three-gods/oracle'
import { QUESTION_MAX_LENGTH } from '@three-gods/shared'
import { Button } from '@/components/ui/Button'
import { cx } from '@/lib/cx'
import { useGameStore } from '@/state/gameStore'
import { useUiStore } from '@/state/uiStore'
import { GOD_COLORS } from '@/three/palette'
import { GodBadge } from '@/components/ui/GodBadge'

/**
 * 对局进行时叠在画面底部的操作条：剩余问题、发问入口、宣判。
 * 只占底部一条，三位神始终完整可见。
 */
export function PlayHud() {
  useHotkeys()
  const phase = useGameStore((state) => state.phase)

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-3 px-3 pb-4 sm:pb-6">
      <QuestionsMeter />
      <div className="pointer-events-auto w-full max-w-3xl">
        {phase === 'compose' ? <Composer /> : phase === 'awaiting' ? <Pondering /> : <Invitation />}
      </div>
    </div>
  )
}

/** 快捷键：1 / 2 / 3 走近对应的神，Esc 退开。光标在输入框里时，数字就只是数字。 */
function useHotkeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (useUiStore.getState().panel !== 'none') {
        return
      }
      const game = useGameStore.getState()
      if (event.key === 'Escape') {
        game.unfocus()
        return
      }
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, select') !== null
      ) {
        return
      }
      const god = GOD_IDS[Number(event.key) - 1]
      if (god) {
        game.focusGod(god)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** 剩余问题是一排会熄灭的光珠；右侧把已得到的回答排成一列，方便随时对照。 */
function QuestionsMeter() {
  const { t } = useTranslation()
  const game = useGameStore((state) => state.game)
  const openPanel = useUiStore((state) => state.openPanel)
  if (!game) {
    return null
  }
  const left = game.maxQuestions - game.questionsUsed

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-full border border-line bg-ink-950/75 px-4 py-2 backdrop-blur-md">
      <span className="flex items-center gap-3">
        <span className="kicker">
          {t(left === 0 ? 'game.limitShort' : left === 1 ? 'game.lastShort' : 'game.questionsLeft')}
        </span>
        <span className="flex gap-2.5" aria-hidden="true">
          {Array.from({ length: game.maxQuestions }, (_, index) => (
            <span
              key={index}
              className={cx(
                'orb',
                index >= left && 'orb--spent',
                left === 1 && index === 0 && 'orb--last',
              )}
            />
          ))}
        </span>
      </span>

      {game.moves.length > 0 && (
        <button
          type="button"
          onClick={() => openPanel('log')}
          className="group flex items-center gap-1.5 text-mist transition-colors hover:text-bone"
          aria-label={t('game.logTitle')}
        >
          <MessagesSquare className="size-3.5" aria-hidden="true" />
          {game.moves.map((move) => (
            <span
              key={move.seq}
              className="flex items-center gap-1 border border-line px-1.5 py-0.5 transition-colors group-hover:border-gold/50"
            >
              <span className="numeral text-[11px]">{move.seq}</span>
              <GodBadge god={move.god} className="size-[13px] border-0 bg-transparent" />
              <span
                className="font-display text-[11px] font-bold tracking-wider"
                style={{ color: move.answer === 'silence' ? undefined : GOD_COLORS[move.god] }}
              >
                {move.answer === 'silence' ? '—' : move.answer.toUpperCase()}
              </span>
            </span>
          ))}
        </button>
      )}
    </div>
  )
}

/** 等待玩家选择发问对象。 */
function Invitation() {
  const { t } = useTranslation()
  const game = useGameStore((state) => state.game)
  const focusGod = useGameStore((state) => state.focusGod)
  const openVerdict = useGameStore((state) => state.openVerdict)
  const openPanel = useUiStore((state) => state.openPanel)
  if (!game) {
    return null
  }
  const exhausted = game.questionsUsed >= game.maxQuestions

  return (
    <div className="panel flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className={cx('text-sm', exhausted ? 'text-gold-bright' : 'text-bone-dim')}>
          {exhausted ? t('game.limitReached') : t('game.pickGod')}
        </span>
        {!exhausted && (
          <div className="flex gap-2">
            {GOD_IDS.map((god, index) => (
              <button
                key={god}
                type="button"
                onClick={() => focusGod(god)}
                className="group inline-flex items-center gap-2 border border-line px-2.5 py-1.5 transition-colors hover:border-gold hover:bg-gold/10"
              >
                <GodBadge god={god} className="size-5" />
                <span className="text-sm text-bone-dim group-hover:text-bone">
                  {t(`gods.${god}`)}
                </span>
                <kbd className="kbd hidden sm:inline-grid">{index + 1}</kbd>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="ml-auto flex gap-2">
        <Button
          variant="ghost"
          icon={<Lightbulb className="size-4" aria-hidden="true" />}
          onClick={() => openPanel('hint')}
        >
          {t('game.hintButton')}
        </Button>
        <Button
          variant="primary"
          className={cx(exhausted && 'animate-pulse-gold')}
          onClick={openVerdict}
        >
          {t('game.verdictButton')}
        </Button>
      </div>
    </div>
  )
}

/** 输入草稿放在模块级：提问失败退回输入态时，已经敲好的问题不该丢。 */
let draft = ''

/** 已选定对象：输入问题。 */
function Composer() {
  const { t } = useTranslation()
  const god = useGameStore((state) => state.focus)
  const unfocus = useGameStore((state) => state.unfocus)
  const [question, setQuestion] = useState(draft)
  const input = useRef<HTMLInputElement>(null)
  const examples = t('game.examples', { returnObjects: true })

  useEffect(() => {
    input.current?.focus({ preventScroll: true })
  }, [god])

  if (!god) {
    return null
  }

  const edit = (value: string): void => {
    draft = value
    setQuestion(value)
  }

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    const text = question.trim()
    if (!text) {
      return
    }
    await useGameStore.getState().ask(text)
    // 提问成功后会离开输入态；仍留在这里说明失败了（原因已由提示说明），保留草稿
    if (useGameStore.getState().phase !== 'compose') {
      edit('')
    }
  }

  return (
    <form
      className="panel panel-ornate p-4 animate-fade-up"
      onSubmit={(event) => void submit(event)}
    >
      <div className="mb-3 flex items-center gap-3">
        <GodBadge god={god} />
        <span className="text-sm text-bone-dim">
          {t('game.askGodLabel', { god: t(`gods.${god}`) })}
        </span>
        <button
          type="button"
          onClick={unfocus}
          className="ml-auto inline-flex items-center gap-1.5 text-xs tracking-widest text-mist transition-colors hover:text-bone"
        >
          {t('common.cancel')}
          <kbd className="kbd">Esc</kbd>
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex gap-3">
        <input
          ref={input}
          className="input flex-1 text-base"
          value={question}
          onChange={(event) => edit(event.target.value)}
          placeholder={examples[0]}
          maxLength={QUESTION_MAX_LENGTH}
          autoComplete="off"
          enterKeyHint="send"
          aria-label={t('game.askGodLabel', { god: t(`gods.${god}`) })}
        />
        <Button
          type="submit"
          variant="primary"
          icon={<Send className="size-4" aria-hidden="true" />}
          disabled={!question.trim()}
        >
          <span className="hidden sm:inline">{t('game.askButton')}</span>
          <kbd className="kbd hidden border-ink-950/40 bg-transparent text-[0.72rem] text-ink-950/70 sm:inline-grid">
            Enter
          </kbd>
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="field-label">{t('game.exampleLabel')}</span>
        {examples.map((example) => (
          <button
            key={example}
            type="button"
            className="max-w-full truncate border border-line px-2.5 py-1 text-xs text-mist transition-colors hover:border-gold hover:text-bone"
            onClick={() => {
              edit(example)
              input.current?.focus({ preventScroll: true })
            }}
          >
            {example}
          </button>
        ))}
      </div>
    </form>
  )
}

/** 问题已发出，神在沉思。 */
function Pondering() {
  const { t } = useTranslation()
  const god = useGameStore((state) => state.focus)
  return (
    <div
      className="panel flex items-center justify-center gap-4 px-6 py-5"
      role="status"
      aria-live="polite"
    >
      <span className="flex gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="size-1.5 animate-bounce rounded-full bg-gold"
            style={{ animationDelay: `${index * 180}ms` }}
          />
        ))}
      </span>
      <span className="text-sm tracking-[0.2em] text-bone">
        {god ? t('game.thinking', { god: t(`gods.${god}`) }) : t('common.loading')}
      </span>
    </div>
  )
}
