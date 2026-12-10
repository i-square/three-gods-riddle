import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackLink, PageFrame } from '@/components/ui/PageFrame'
import { LemmaLab } from './LemmaLab'

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'] as const

/** 逻辑讲堂：谜题本身、为何直接问不行、关键引理及其证明、三问解法，外加一间可以亲手验证引理的实验室。 */
export function LearnPage() {
  const { t } = useTranslation()
  const steps = t('learn.solutionSteps', { returnObjects: true })

  return (
    <PageFrame
      kicker={t('learn.kicker')}
      title={t('learn.title')}
      action={<BackLink to="/">{t('common.temple')}</BackLink>}
    >
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <article className="space-y-6">
          <Section index={0} title={t('learn.puzzleTitle')}>
            <p>{t('learn.puzzleBody')}</p>
          </Section>

          <Section index={1} title={t('learn.whyTitle')}>
            <p>{t('learn.whyBody')}</p>
          </Section>

          <Section index={2} title={t('learn.lemmaTitle')}>
            <p className="border-l-2 border-gold pl-4 font-serif text-[15px] leading-relaxed text-bone">
              {t('learn.lemmaBody')}
            </p>
          </Section>

          <Section index={3} title={t('learn.proofTitle')}>
            <p>{t('learn.proofBody')}</p>
          </Section>

          <Section index={4} title={t('learn.solutionTitle')}>
            <ol className="space-y-3">
              {steps.map((step, index) => (
                <li key={step} className="grid grid-cols-[30px_1fr] gap-3">
                  <span className="numeral pt-0.5 text-lg text-gold">{index + 1}</span>
                  <p>{step}</p>
                </li>
              ))}
            </ol>
          </Section>
        </article>

        <aside className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
          <LemmaLab />
        </aside>
      </div>
    </PageFrame>
  )
}

function Section({
  index,
  title,
  children,
}: {
  index: number
  title: string
  children: ReactNode
}) {
  return (
    <section className="panel panel-ornate p-5 sm:p-6">
      <p className="kicker mb-1">{NUMERALS[index]}</p>
      <h2 className="title-display mb-3 text-xl">{title}</h2>
      <div className="space-y-3 text-sm leading-[1.9] text-bone-dim">{children}</div>
    </section>
  )
}
