const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const

export type LogLevel = keyof typeof LEVELS

export interface LogFields {
  [key: string]: unknown
}

export interface Logger {
  debug(message: string, fields?: LogFields): void
  info(message: string, fields?: LogFields): void
  warn(message: string, fields?: LogFields): void
  error(message: string, fields?: LogFields): void
  child(bindings: LogFields): Logger
}

function serialize(fields: LogFields | undefined): string {
  if (!fields) {
    return ''
  }
  const parts: string[] = []
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) {
      continue
    }
    const text = value instanceof Error ? value.message : (JSON.stringify(value) ?? String(value))
    parts.push(`${key}=${text}`)
  }
  return parts.length ? ` ${parts.join(' ')}` : ''
}

/** 极简结构化日志：单行文本，便于 docker logs / journald 采集。 */
export function createLogger(threshold: LogLevel, bindings: LogFields = {}): Logger {
  const emit = (level: LogLevel, message: string, fields?: LogFields) => {
    if (LEVELS[level] < LEVELS[threshold]) {
      return
    }
    const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${message}${serialize({ ...bindings, ...fields })}`
    ;(level === 'error' ? process.stderr : process.stdout).write(`${line}\n`)
  }
  return {
    debug: (message, fields) => emit('debug', message, fields),
    info: (message, fields) => emit('info', message, fields),
    warn: (message, fields) => emit('warn', message, fields),
    error: (message, fields) => emit('error', message, fields),
    child: (extra) => createLogger(threshold, { ...bindings, ...extra }),
  }
}

/** 测试用：把日志收进内存而不是打到控制台。 */
export function createSilentLogger(): Logger & { readonly lines: string[] } {
  const lines: string[] = []
  const record = (level: LogLevel) => (message: string, fields?: LogFields) => {
    lines.push(`${level} ${message}${serialize(fields)}`)
  }
  return {
    lines,
    debug: record('debug'),
    info: record('info'),
    warn: record('warn'),
    error: record('error'),
    child: () => createSilentLogger(),
  }
}
