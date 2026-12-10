import { PlugZap, Save } from 'lucide-react'
import { useEffect, useState, type ReactNode, type SubmitEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { describe } from '@three-gods/oracle'
import type { LlmConfigUpdate, LlmConfigView, LlmTestResponse } from '@three-gods/shared'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { cx } from '@/lib/cx'
import { currentLocale } from '@/i18n'
import { useAdminStore } from '@/state/adminStore'
import { toast } from '@/state/toastStore'

type TextField = 'baseUrl' | 'model'
type NumberField = 'temperature' | 'maxTokens' | 'timeoutMs'
type Field = TextField | NumberField

/** 三个数值字段：各自的输入范围与服务端校验规则一致。 */
const NUMBER_FIELDS: ReadonlyArray<{
  field: NumberField
  label: 'admin.temperature' | 'admin.maxTokens' | 'admin.timeout'
  min: number
  max: number
  step: number
}> = [
  { field: 'temperature', label: 'admin.temperature', min: 0, max: 2, step: 0.1 },
  { field: 'maxTokens', label: 'admin.maxTokens', min: 128, max: 32768, step: 1 },
  { field: 'timeoutMs', label: 'admin.timeout', min: 1000, max: 120000, step: 500 },
]

/** 语言服务配置。数据取回后交给表单；每次保存成功都用新配置重新挂载表单，草稿自然归零。 */
export function LlmPanel() {
  const { t } = useTranslation()
  const config = useAdminStore((state) => state.llm)
  const error = useAdminStore((state) => state.error)
  const loadLlm = useAdminStore((state) => state.loadLlm)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    void loadLlm()
  }, [loadLlm])

  return (
    <section className="panel panel-ornate p-5 sm:p-6">
      <h2 className="title-display text-xl">{t('admin.llmTitle')}</h2>
      <p className="mb-5 mt-2 text-sm leading-relaxed text-bone-dim">{t('admin.llmDesc')}</p>

      {config ? (
        <LlmForm key={version} config={config} onSaved={() => setVersion((value) => value + 1)} />
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-bone-dim" role="alert">
          <span>{error}</span>
          <Button onClick={() => void loadLlm()}>{t('common.retry')}</Button>
        </div>
      ) : (
        <Spinner />
      )}
    </section>
  )
}

function LlmForm({ config, onSaved }: { config: LlmConfigView; onSaved: () => void }) {
  const { t } = useTranslation()
  const updateLlm = useAdminStore((state) => state.updateLlm)
  const runTest = useAdminStore((state) => state.runTest)
  const testing = useAdminStore((state) => state.testing)
  const test = useAdminStore((state) => state.test)
  const [mock, setMock] = useState(config.mock)
  const [values, setValues] = useState<Record<Field, string>>({
    baseUrl: config.baseUrl,
    model: config.model,
    temperature: String(config.temperature),
    maxTokens: String(config.maxTokens),
    timeoutMs: String(config.timeoutMs),
  })
  // 被标记为「恢复环境值」的字段：保存时清除它们的运行时覆盖
  const [resetting, setResetting] = useState<Partial<Record<Field, true>>>({})
  const [apiKey, setApiKey] = useState('')
  const [dropApiKey, setDropApiKey] = useState(false)
  const [saving, setSaving] = useState(false)

  /** 某个文本字段的新值：标记为恢复时给出 null（清除覆盖），没改动则为 undefined。 */
  function textPatch(field: TextField): string | null | undefined {
    if (resetting[field]) {
      return config.sources[field] === 'override' ? null : undefined
    }
    return values[field] === config[field] ? undefined : values[field]
  }

  /** 数值字段同理。 */
  function numberPatch(field: NumberField): number | null | undefined {
    if (resetting[field]) {
      return config.sources[field] === 'override' ? null : undefined
    }
    return values[field] === String(config[field]) ? undefined : Number(values[field])
  }

  const baseUrl = textPatch('baseUrl')
  const model = textPatch('model')
  const temperature = numberPatch('temperature')
  const maxTokens = numberPatch('maxTokens')
  const timeoutMs = numberPatch('timeoutMs')
  const clearApiKey = dropApiKey && config.sources.apiKey === 'override'

  /** 相对当前配置实际改动的内容；省略的字段表示不改动。 */
  const patch: LlmConfigUpdate = {
    ...(mock !== config.mock && { mock }),
    ...(baseUrl !== undefined && { baseUrl }),
    ...(model !== undefined && { model }),
    ...(temperature !== undefined && { temperature }),
    ...(maxTokens !== undefined && { maxTokens }),
    ...(timeoutMs !== undefined && { timeoutMs }),
    ...(clearApiKey && { clearApiKey: true as const }),
    ...(apiKey && !dropApiKey && { apiKey }),
  }
  const dirty = Object.keys(patch).length > 0

  const edit = (field: Field, value: string): void => {
    setValues((current) => ({ ...current, [field]: value }))
    // 一旦动手改，就不再视为"要恢复环境值"
    setResetting((current) => (current[field] ? { ...current, [field]: undefined } : current))
  }

  const toggleReset = (field: Field): void =>
    setResetting((current) => ({ ...current, [field]: current[field] ? undefined : true }))

  const save = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    setSaving(true)
    try {
      if (await updateLlm(patch)) {
        toast.success(t('admin.saved'))
        onSaved()
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="grid gap-5" onSubmit={(event) => void save(event)}>
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 accent-gold"
          checked={mock}
          onChange={(event) => setMock(event.target.checked)}
        />
        <span>
          <span className="text-sm text-bone">{t('admin.mock')}</span>
          <span className="block text-xs leading-relaxed text-mist">{t('admin.mockDesc')}</span>
        </span>
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <FieldShell
          label={t('admin.baseUrl')}
          overridden={config.sources.baseUrl === 'override'}
          resetting={Boolean(resetting.baseUrl)}
          onToggleReset={() => toggleReset('baseUrl')}
        >
          <input
            className="input"
            type="url"
            required
            disabled={Boolean(resetting.baseUrl)}
            value={values.baseUrl}
            onChange={(event) => edit('baseUrl', event.target.value)}
          />
        </FieldShell>

        <FieldShell
          label={t('admin.model')}
          overridden={config.sources.model === 'override'}
          resetting={Boolean(resetting.model)}
          onToggleReset={() => toggleReset('model')}
        >
          <input
            className="input"
            required
            disabled={Boolean(resetting.model)}
            value={values.model}
            onChange={(event) => edit('model', event.target.value)}
          />
        </FieldShell>

        {NUMBER_FIELDS.map(({ field, label, min, max, step }) => (
          <FieldShell
            key={field}
            label={t(label)}
            overridden={config.sources[field] === 'override'}
            resetting={Boolean(resetting[field])}
            onToggleReset={() => toggleReset(field)}
          >
            <input
              className="input"
              type="number"
              required
              disabled={Boolean(resetting[field])}
              value={values[field]}
              onChange={(event) => edit(field, event.target.value)}
              min={min}
              max={max}
              step={step}
            />
          </FieldShell>
        ))}
      </div>

      <div className="field">
        <span className="flex items-center gap-2">
          <span className="field-label">{t('admin.apiKey')}</span>
          <span className="tag">
            {t('admin.apiKeyHint', {
              hint: config.hasApiKey ? config.apiKeyHint : t('admin.apiKeyMissing'),
            })}
          </span>
          {config.sources.apiKey === 'override' && (
            <button
              type="button"
              aria-pressed={dropApiKey}
              onClick={() => setDropApiKey((value) => !value)}
              className={cx(
                'tag transition-colors hover:text-gold',
                dropApiKey && 'border-gold text-gold',
              )}
            >
              {t('admin.apiKeyClear')}
            </button>
          )}
        </span>
        <input
          className="input"
          type="password"
          autoComplete="off"
          disabled={dropApiKey}
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          placeholder={dropApiKey ? t('admin.sourceEnv') : t('admin.apiKeyPlaceholder')}
        />
      </div>

      <div className="flex flex-wrap items-start gap-3 border-t border-line pt-5">
        <Button
          type="submit"
          variant="primary"
          loading={saving}
          disabled={!dirty}
          icon={<Save className="size-4" aria-hidden="true" />}
        >
          {t('admin.save')}
        </Button>
        <Button
          variant="default"
          loading={testing}
          disabled={dirty}
          title={dirty ? t('admin.saveFirst') : undefined}
          icon={<PlugZap className="size-4" aria-hidden="true" />}
          onClick={() => void runTest()}
        >
          {t('admin.test')}
        </Button>
        <div className="min-w-48 flex-1">{test && <TestResult test={test} />}</div>
      </div>
    </form>
  )
}

function FieldShell({
  label,
  overridden,
  resetting,
  onToggleReset,
  children,
}: {
  label: string
  overridden: boolean
  resetting: boolean
  onToggleReset: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <label className="field">
      <span className="flex items-center gap-2">
        <span className="field-label">{label}</span>
        {overridden ? (
          <button
            type="button"
            aria-pressed={resetting}
            onClick={onToggleReset}
            className={cx(
              'tag transition-colors hover:text-gold',
              resetting && 'border-gold text-gold',
            )}
            title={t('admin.resetField')}
          >
            {t('admin.resetField')}
          </button>
        ) : (
          <span className="tag">{t('admin.sourceEnv')}</span>
        )}
      </span>
      {children}
    </label>
  )
}

function TestResult({ test }: { test: LlmTestResponse }) {
  const { t } = useTranslation()
  return (
    <div
      className={cx(
        'border-l-2 py-1 pl-4 text-sm',
        test.ok ? 'border-god-b/60 text-god-b' : 'border-false/60 text-false',
      )}
      role="status"
    >
      <p>{test.ok ? t('admin.testOk', { ms: test.latencyMs }) : t('admin.testFail')}</p>
      {test.ok && test.sample && (
        <p className="mt-1 text-bone-dim">
          {t('admin.testSample', { sample: describe(test.sample, currentLocale()) })}
        </p>
      )}
      {test.error && <p className="mt-1 text-bone-dim">{test.error}</p>}
    </div>
  )
}
