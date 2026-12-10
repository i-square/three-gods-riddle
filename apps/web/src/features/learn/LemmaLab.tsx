import { Dices } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  explain,
  respond,
  type ExplainLine,
  type Locale,
  type Prop,
  type Rng,
  type Role,
  type World,
} from '@three-gods/oracle'
import type { GodId, Word } from '@three-gods/shared'
import { Button } from '@/components/ui/Button'
import { RoleSigil } from '@/components/ui/Sigil'
import { cx } from '@/lib/cx'
import { currentLocale } from '@/i18n'
import { ROLE_COLORS } from '@/three/palette'

/** 被问的神固定是 A（真理）、B（谎言）、C（随机）之一，所以任选身份都不会破坏局面的合法性。 */
const ASKED: Record<Role, GodId> = { True: 'A', False: 'B', Random: 'C' }

interface LabResult {
  word: Word | null
  lines: ExplainLine[]
}

/**
 * 引理实验室：同一句话，直接问与用引理问，答案并排对照。
 * 拨动语言、神的身份、Q 的真假——直接问的答案随之乱跳，用引理问的答案只跟着 Q 走。
 */
export function LemmaLab() {
  const { t } = useTranslation()
  const [yes, setYes] = useState<Word>('da')
  const [role, setRole] = useState<Role>('False')
  const [truth, setTruth] = useState(true)
  const [seed, setSeed] = useState(1)

  const world: World = { roles: { A: 'True', B: 'False', C: 'Random' }, yesWord: yes }
  const me = ASKED[role]
  const rng = seeded(seed)
  const locale = currentLocale()
  // 直接问：「Q 是真的吗？」——答案随语言与被问的神一起变化
  const plain = interpret({ lit: truth }, world, me, rng, locale)
  // 引理问：「如果我问你 Q，你会回答 Ja 吗？」——答案只跟着 Q 走
  const lemma = interpret({ says: [me, 'ja', { lit: truth }] }, world, me, rng, locale)

  return (
    <div className="panel panel-ornate space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="title-display text-xl">{t('learn.labTitle')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-bone-dim">{t('learn.labDesc')}</p>
      </div>

      <OptionGroup label={t('learn.labLanguage')}>
        {(['ja', 'da'] as const).map((word) => (
          <Chip key={word} selected={yes === word} onClick={() => setYes(word)}>
            <span className="font-display text-xs font-bold tracking-wider">
              {word.toUpperCase()}
            </span>{' '}
            = {t('notes.yes')}
          </Chip>
        ))}
      </OptionGroup>

      <OptionGroup label={t('learn.labGod')}>
        {(['True', 'False', 'Random'] as const).map((candidate) => (
          <Chip
            key={candidate}
            selected={role === candidate}
            onClick={() => setRole(candidate)}
            color={ROLE_COLORS[candidate]}
          >
            <RoleSigil role={candidate} size={16} />
            {t(`roles.${candidate}`)}
          </Chip>
        ))}
      </OptionGroup>

      <OptionGroup label={t('learn.labTruth')}>
        <Chip selected={truth} onClick={() => setTruth(true)}>
          Q {t('learn.labTrue')}
        </Chip>
        <Chip selected={!truth} onClick={() => setTruth(false)}>
          Q {t('learn.labFalse')}
        </Chip>
      </OptionGroup>

      <div className="grid gap-3 sm:grid-cols-2">
        <OutcomeCard
          label={t('learn.labPlain')}
          question={t('learn.labPlainQuestion')}
          result={plain}
        />
        <OutcomeCard
          label={t('learn.labLemma')}
          question={t('learn.labQuestion')}
          result={lemma}
          color={ROLE_COLORS.True}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-xs leading-relaxed text-mist">{t('learn.labNote')}</p>
        {role === 'Random' && (
          <Button
            variant="ghost"
            icon={<Dices className="size-4" aria-hidden="true" />}
            onClick={() => setSeed((value) => value + 1)}
          >
            {t('learn.labReroll')}
          </Button>
        )}
      </div>
    </div>
  )
}

/** 用与神殿相同的内核算出这位神会怎么回答，以及完整的推演。 */
function interpret(prop: Prop, world: World, me: GodId, rng: Rng, locale: Locale): LabResult {
  const outcome = respond(prop, world, me, rng)
  if (outcome.kind === 'silence') {
    return { word: null, lines: [] }
  }
  return { word: outcome.word, lines: explain(prop, world, me, outcome, locale) }
}

/** 可复现的伪随机数：同一组选项每次渲染掷出同一个词，界面才不会乱闪。 */
function seeded(seed: number): Rng {
  let state = Math.imul(seed, 0x9e3779b9) >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function OptionGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="field-label mb-2">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

function Chip({
  selected,
  onClick,
  color,
  children,
}: {
  selected: boolean
  onClick: () => void
  color?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="choice py-2 text-sm"
      style={{ '--choice-color': color } as CSSProperties}
    >
      {children}
    </button>
  )
}

function OutcomeCard({
  label,
  question,
  result,
  color,
}: {
  label: string
  question: string
  result: LabResult
  color?: string
}) {
  return (
    <div className="border border-line bg-ink-950/50 p-4">
      <p className="kicker mb-2">{label}</p>
      <p className="font-serif text-[15px] leading-relaxed text-bone">{question}</p>
      <p
        className={cx(
          'font-display mt-4 text-5xl font-bold leading-none tracking-[0.16em]',
          color ? 'text-gold-bright' : 'text-bone-dim',
        )}
        data-testid="lab-answer"
        style={{ textShadow: color ? `0 0 34px ${color}88` : undefined }}
      >
        {result.word?.toUpperCase() ?? '· · ·'}
      </p>
      <ol className="mt-4 space-y-1 border-t border-line pt-4">
        {result.lines.map((line, index) => (
          <li
            key={index}
            className={cx('trace-step', line.kind === 'conclusion' && 'trace-step--conclusion')}
          >
            {line.text}
          </li>
        ))}
      </ol>
    </div>
  )
}
