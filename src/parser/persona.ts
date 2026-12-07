import type { Stats } from './types'

type Base = Omit<Stats, 'persona' | 'commitMessage'>

interface Persona {
  id: string
  name: string
  line: string
  score: (s: Base) => number // 0..1+, highest wins
}

const share = (a: number, b: number) => (b ? a / b : 0)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export const PERSONAS: Persona[] = [
  {
    id: 'night-owl',
    name: 'The Night Owl',
    line: 'Your best ideas showed up after everyone else logged off.',
    score: (s) => share(sum(s.hourly.slice(0, 5)) + s.hourly[22] + s.hourly[23], s.prompts) * 2.2,
  },
  {
    id: 'early-bird',
    name: 'The Early Bird',
    line: 'Shipping before the coffee was even ready.',
    score: (s) => share(sum(s.hourly.slice(5, 9)), s.prompts) * 3,
  },
  {
    id: 'delegator',
    name: 'The Delegator',
    line: 'Why do one thing when you can send five agents to do it?',
    score: (s) => Math.min(1.2, share(s.subagents, s.sessions) / 3),
  },
  {
    id: 'perfectionist',
    name: 'The Perfectionist',
    line: '"Close, but again." You knew exactly what you wanted.',
    score: (s) => Math.min(1.2, share(s.vibes.no + s.vibes.again, s.prompts) * 3),
  },
  {
    id: 'speedrunner',
    name: 'The Speedrunner',
    line: 'Short prompts, fast turns, zero ceremony.',
    score: (s) => (s.avgPromptWords && s.avgPromptWords < 14 ? (14 - s.avgPromptWords) / 10 + share(s.prompts, 3000) * 0.3 : 0),
  },
  {
    id: 'novelist',
    name: 'The Novelist',
    line: 'Every prompt a spec. Claude never had to guess.',
    score: (s) => (s.avgPromptWords > 45 ? Math.min(1.2, (s.avgPromptWords - 45) / 60 + 0.5) : 0),
  },
  {
    id: 'polyglot',
    name: 'The Polyglot',
    line: 'Language barriers? Never heard of them.',
    score: (s) => (s.languages.length >= 5 ? share(s.languages.length, 6) * 0.9 : 0),
  },
  {
    id: 'loyalist',
    name: 'The Loyalist',
    line: 'One project. Total commitment.',
    score: (s) => (s.projects[0] ? share(s.projects[0].prompts, s.prompts) * 1.1 : 0),
  },
  {
    id: 'explorer',
    name: 'The Explorer',
    line: 'New folder, new idea, new adventure. Repeat.',
    score: (s) => (s.projects.length >= 8 ? 0.55 + share(s.projects.length, 40) : 0),
  },
  {
    id: 'sweetheart',
    name: 'The Sweetheart',
    line: 'You said please and thank you to a terminal. Iconic.',
    score: (s) => Math.min(1.2, share(s.vibes.please + s.vibes.thanks, s.prompts) * 4),
  },
]

export function pickPersona(s: Base) {
  let best = PERSONAS[0]
  let bestScore = -1
  for (const p of PERSONAS) {
    const v = p.score(s)
    if (v > bestScore) {
      best = p
      bestScore = v
    }
  }
  return { id: best.id, name: best.name, line: best.line }
}

const hourLabel = (h: number) => (h === 0 ? '12am' : h < 12 ? `${h}am` : h === 12 ? '12pm' : `${h - 12}pm`)

// Stable per person: same stats -> same pick, different people -> different picks.
export function seedOf(s: Pick<Base, 'prompts' | 'sessions' | 'tokens'>): number {
  let h = 2166136261
  for (const n of [s.prompts, s.sessions, s.tokens.total % 1e9]) {
    h ^= Math.floor(n)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h
}
export const pickBy = <T,>(xs: T[], seed: number, salt = 0) => xs[(seed + salt * 7919) % xs.length]

export function commitMessage(s: Base, p: { id: string }): string {
  const f = (n: number) => Math.round(n).toLocaleString('en-US')
  const proj = s.projects[0]?.name ?? 'everything'
  const lang = (s.languages[0]?.name ?? 'code').toLowerCase()
  const n = f(s.prompts)
  const hr = hourLabel(s.peakHour)
  const opts: Record<string, string[]> = {
    'night-owl': [`fix(${proj}): ${n} prompts, mostly after ${hr}`, `chore: sleep schedule deprecated, ${f(s.hours)} hrs shipped`, `feat: ${lang} by moonlight`],
    'early-bird': [`feat(${proj}): shipped before breakfast, ${n} times`, `chore: coffee.exe not required`, `perf: peak output at ${hr}`],
    delegator: [`chore: delegated ${f(s.subagents)} tasks to agents`, `refactor: me -> manager of ${f(s.subagents)} subagents`, `feat(${proj}): spun up a team, kept the credit`],
    perfectionist: [`refactor(${proj}): no, again, but better`, `fix: said "no" ${f(s.vibes.no)} times, worth it`, `style: one more pass (x${f(s.vibes.again + 1)})`],
    speedrunner: [`feat: ${n} prompts, ${s.avgPromptWords} words each, no time to explain`, `perf: ${s.avgPromptWords} words per prompt, any% run`, `feat(${proj}): go go go`],
    novelist: [`docs: wrote ${f(s.wordsTyped)} words of specs`, `docs(${proj}): ${s.avgPromptWords}-word prompts, zero ambiguity`, `feat: the spec is the product`],
    polyglot: [`feat: ${s.languageCount ?? s.languages.length} languages, one brain`, `chore: fluent in ${s.languages.slice(0, 3).map((l) => l.name.toLowerCase()).join(', ').replace(/, ([^,]+)$/, ' and $1')}`, `build: ${lang} today, something else tomorrow`],
    loyalist: [`feat(${proj}): one more thing (x${n})`, `chore(${proj}): still here, still shipping`, `feat(${proj}): ${f(s.projects[0]?.hours ?? 0)} hrs, zero regrets`],
    explorer: [`init: ${s.projects.length}+ projects started, the rest is history`, `chore: mkdir new-idea (again)`, `feat: ${s.projects.length} repos, ${s.languageCount ?? s.languages.length} languages, 1 attention span`],
    sweetheart: [`style: said please ${f(s.vibes.please)} times`, `docs: thanked claude ${f(s.vibes.thanks)} times`, `feat(${proj}): built with manners`],
  }
  const list = opts[p.id] ?? [`feat(${proj}): a year of ${lang}`]
  return pickBy(list, seedOf(s))
}
