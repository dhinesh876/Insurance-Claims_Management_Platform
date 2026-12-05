const levels = ['debug', 'info', 'warn', 'error'] as const
type Level = typeof levels[number]

/** Keep startup and application diagnostics consistent with LOG_LEVEL. */
export function log(level: Level, message: string, error?: unknown) {
  const selected = levels.find(value => value === process.env.LOG_LEVEL) ?? 'info'
  if (levels.indexOf(level) >= levels.indexOf(selected)) {
    console[level](message, ...(error === undefined ? [] : [error]))
  }
}
