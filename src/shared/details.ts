import type { OpeningHours } from './types'

/** "Mon–Fri 09:00–18:00, Sat 10:00–14:00", day names in the page's language. */
export function formatHours(hours: OpeningHours[], locale: string): string {
  let format: Intl.DateTimeFormat
  try {
    format = new Intl.DateTimeFormat(locale || 'en', { weekday: 'short', timeZone: 'UTC' })
  } catch {
    format = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' })
  }
  // 2024-01-01 was a Monday.
  const dayName = (day: number): string => format.format(new Date(Date.UTC(2024, 0, 1 + day)))
  return hours
    .filter((row) => row.days.length && row.opens && row.closes)
    .map((row) => {
      const days = [...new Set(row.days)].sort((a, b) => a - b)
      const runs: number[][] = []
      for (const day of days) {
        const run = runs[runs.length - 1]
        if (run && run[run.length - 1] === day - 1) run.push(day)
        else runs.push([day])
      }
      const label = runs
        .map((run) =>
          run.length > 2
            ? `${dayName(run[0])}–${dayName(run[run.length - 1])}`
            : run.map(dayName).join(', ')
        )
        .join(', ')
      return `${label} ${row.opens}–${row.closes}`
    })
    .join(', ')
}
