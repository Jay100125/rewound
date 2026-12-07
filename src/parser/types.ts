// The summary that powers every slide. It must never contain raw prompt text
// or code: only counts, names and labels. This is also what goes in share links.

export interface Ranked {
  name: string
  count: number
}

export interface ProjectStat {
  name: string
  prompts: number
  sessions: number
  hours: number
  firstDay: string // yyyy-mm-dd
  topLanguage: string | null
}

export interface SessionStat {
  title: string | null
  project: string
  prompts: number
  minutes: number
  day: string
  messages?: number
}

export interface Stats {
  v: 1
  year: number
  generatedAt: string
  firstEverDay: string | null
  detailFrom: string | null // first day the detailed chat files still cover
  fullYear: boolean // true when stats-cache.json filled in the whole year

  // volume
  sessions: number
  prompts: number
  messages: number // all messages both ways (from stats-cache when present)
  wordsTyped: number
  avgPromptWords: number
  claudeReplies: number
  hours: number // active hours (gaps over 30 min don't count); estimated when fullYear
  hoursEstimated: boolean
  thinkingMinutes: number

  // tokens
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number }
  models: Ranked[] // by tokens

  // time
  activeDays: number
  longestStreak: { days: number; from: string; to: string }
  busiestDay: { day: string; count: number; unit: 'prompts' | 'messages' } | null
  hourly: number[] // 24 buckets, prompts by local hour
  weekday: number[] // 7 buckets, 0 = Sunday
  monthly: number[] // 12 buckets
  peakHour: number

  // work
  toolCalls: number
  tools: Ranked[]
  bash: Ranked[] // first word of shell commands
  linesWritten: number
  filesTouched: number
  topFile: Ranked | null
  languages: Ranked[] // by files edited (top 6)
  languageCount?: number // all languages touched
  subagents: number
  skills: Ranked[]
  slashCommands: Ranked[]
  mcpServers: Ranked[]
  interrupts: number

  // you
  projects: ProjectStat[]
  longestSession: SessionStat | null
  topWords: Ranked[]
  vibes: { please: number; thanks: number; bro: number; sorry: number; wtf: number; no: number; again: number }
  eras: { month: number; project: string }[]
  persona: { id: string; name: string; line: string }
  commitMessage: string
}
