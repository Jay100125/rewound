export const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

export function compact(n: number): { num: string; unit: string } {
  if (n >= 1e9) return { num: (n / 1e9).toFixed(n >= 1e11 ? 0 : 1), unit: 'billion' }
  if (n >= 1e6) return { num: (n / 1e6).toFixed(n >= 1e8 ? 0 : 1), unit: 'million' }
  if (n >= 1e4) return { num: (n / 1e3).toFixed(0), unit: 'thousand' }
  return { num: fmt(n), unit: '' }
}

export const hourLabel = (h: number) => (h === 0 ? '12AM' : h < 12 ? `${h}AM` : h === 12 ? '12PM' : `${h - 12}PM`)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthName = (m: number) => MONTHS[m]
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function prettyDay(day: string) {
  const [, m, d] = day.split('-').map(Number)
  return `${MONTHS[m - 1]} ${d}`
}
