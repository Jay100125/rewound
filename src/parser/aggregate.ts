import type { Ranked, Stats, ProjectStat, SessionStat } from './types'
import { STOPWORDS, codeLanguageOf } from './lexicon'
import { pickPersona, commitMessage } from './persona'

// Feed it every line of every ~/.claude/projects/**/*.jsonl file, then call finish().
// Works the same in a browser worker and in Node.

const GAP_MS = 30 * 60 * 1000
const MAX_USER_LINE = 400_000 // bigger user lines are tool results, never typed prompts

interface Sess {
  project: string
  title: string | null
  prompts: number
  times: number[]
}

const bump = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n)
const top = (m: Map<string, number>, n: number): Ranked[] =>
  [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }))

const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const baseName = (p: string) => {
  const b = p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p
  try {
    return decodeURIComponent(b)
  } catch {
    return b
  }
}
const INTERNAL_TOOLS = new Set(['SubagentHandback', 'TodoWrite', 'ToolSearch', 'StructuredOutput'])

export class Aggregator {
  readonly year: number
  private seenMsg = new Set<string>()
  private seenLine = new Set<string>()
  private seenTool = new Set<string>()
  private sessions = new Map<string, Sess>()
  private titles = new Map<string, string>()
  private firstEver: number | null = null

  private tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  private models = new Map<string, number>()
  private replies = 0
  private thinkingMs = 0

  private prompts = 0
  private words = 0
  private promptLens: number[] = []
  private days = new Map<string, number>()
  private hourly = new Array(24).fill(0)
  private weekday = new Array(7).fill(0)
  private monthly = new Array(12).fill(0)
  private monthProject = Array.from({ length: 12 }, () => new Map<string, number>())

  private tools = new Map<string, number>()
  private toolCalls = 0
  private bash = new Map<string, number>()
  private files = new Map<string, number>()
  private langs = new Map<string, Set<string>>() // language -> unique file paths
  private projectLangs = new Map<string, Map<string, number>>()
  private linesWritten = 0
  private subagents = 0
  // every subagent run has its own transcript with an agentId, including ones a workflow starts
  private agentSeen = new Set<string>()
  private agentRuns = 0
  private skills = new Map<string, number>()
  private slash = new Map<string, number>()
  private mcp = new Map<string, number>()
  private interrupts = 0

  private wordCounts = new Map<string, number>()
  private vibes = { please: 0, thanks: 0, bro: 0, sorry: 0, wtf: 0, no: 0, again: 0 }

  private tokensByDay = new Map<string, number>()
  private caches: StatsCache[] = []

  constructor(year: number) {
    this.year = year
  }

  addLine(line: string) {
    if (line.length < 20) return
    if (line.includes('"isSidechain":true')) this.onAgentLine(line)
    const isUser = line.includes('"type":"user"')
    const isAsst = !isUser && line.includes('"type":"assistant"')
    const isTitle = !isUser && !isAsst && (line.includes('"type":"ai-title"') || line.includes('"type":"summary"'))
    if (!isUser && !isAsst && !isTitle) return
    if (isUser && line.length > MAX_USER_LINE) return
    let d: any
    try {
      d = JSON.parse(line)
    } catch {
      return
    }
    if (d.type === 'ai-title' && d.sessionId && d.aiTitle) this.titles.set(d.sessionId, String(d.aiTitle))
    else if (d.type === 'user') this.onUser(d)
    else if (d.type === 'assistant') this.onAssistant(d)
  }

  // decided on the first line of each agent: its prompt (old versions start a "Warmup" agent per session: not real work)
  private onAgentLine(line: string) {
    const a = /"agentId":"([^"]+)"/.exec(line)
    if (!a || this.agentSeen.has(a[1])) return
    this.agentSeen.add(a[1])
    const ts = /"timestamp":"([^"]+)"/.exec(line)
    if (!ts || new Date(ts[1]).getFullYear() !== this.year) return
    if (/"content":"Warmup"/.test(line)) return
    this.agentRuns++
  }

  // ~/.claude/stats-cache.json: running totals Claude Code keeps even after old chats are cleaned up
  addStatsCache(text: string) {
    try {
      const c = JSON.parse(text)
      if (c && Array.isArray(c.dailyActivity)) this.caches.push(c)
    } catch {
      /* not a stats cache */
    }
  }

  private when(d: any): Date | null {
    if (!d.timestamp) return null
    const t = new Date(d.timestamp)
    if (isNaN(+t)) return null
    if (this.firstEver === null || +t < this.firstEver) this.firstEver = +t
    return t.getFullYear() === this.year ? t : null
  }

  private session(d: any): Sess | null {
    if (d.isSidechain || !d.sessionId) return null
    let s = this.sessions.get(d.sessionId)
    if (!s) {
      s = { project: d.cwd ? baseName(d.cwd) : 'unknown', title: null, prompts: 0, times: [] }
      this.sessions.set(d.sessionId, s)
    }
    return s
  }

  private onUser(d: any) {
    const t = this.when(d)
    if (!t || d.isMeta || d.isSidechain) return
    if (d.origin && d.origin.kind && d.origin.kind !== 'human') return
    const c = d.message?.content
    let text = ''
    if (typeof c === 'string') text = c
    else if (Array.isArray(c)) {
      if (c.some((b: any) => b?.type === 'tool_result')) return
      text = c.filter((b: any) => b?.type === 'text').map((b: any) => b.text).join('\n')
    }
    text = text.trim()
    if (!text) return
    const s = this.session(d)
    s?.times.push(+t)

    if (text.startsWith('[Request interrupted')) {
      this.interrupts++
      return
    }
    const cmd = text.match(/<command-name>\/?([^<\s]+)<\/command-name>/)
    if (cmd) {
      bump(this.slash, '/' + cmd[1])
      return
    }
    if (/^<(local-command|task-notification|system-reminder|bash-)/.test(text) || text.startsWith('Caveat:')) return

    // a real typed prompt
    this.prompts++
    if (s) s.prompts++
    const key = dayKey(t)
    bump(this.days, key)
    this.hourly[t.getHours()]++
    this.weekday[t.getDay()]++
    this.monthly[t.getMonth()]++
    if (s) bump(this.monthProject[t.getMonth()], s.project)

    // count only what was typed: drop tagged blocks (pastes, reminders), code fences, urls and paths
    const clean = text
      .replace(/<([a-z_-]+)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/```[\s\S]*?```/g, ' ')
      .split('\n')
      .filter(isProse)
      .join(' ')
      .replace(/\S*[/\\]\S*/g, ' ')
      .toLowerCase()
    const ws = clean.match(/[a-z][a-z']+/g) ?? []
    this.words += ws.length
    this.promptLens.push(ws.length)
    for (const w of ws) {
      if (w === 'please' || w === 'pls' || w === 'plz') this.vibes.please++
      else if (w === 'thanks' || w === 'thank' || w === 'thx') this.vibes.thanks++
      else if (w === 'bro' || w === 'bruh' || w === 'dude') this.vibes.bro++
      else if (w === 'sorry') this.vibes.sorry++
      else if (w === 'wtf') this.vibes.wtf++
      else if (w === 'no' || w === 'nope' || w === 'wrong') this.vibes.no++
      else if (w === 'again' || w === 'redo' || w === 'retry') this.vibes.again++
      if (w.length >= 4 && !STOPWORDS.has(w)) bump(this.wordCounts, w)
    }
  }

  private onAssistant(d: any) {
    const m = d.message
    if (!m) return
    const t = this.when(d)
    if (!t) return
    const s = this.session(d)
    s?.times.push(+t)

    const real = m.model && m.model !== '<synthetic>'
    // Tokens are counted the way Claude Code's /stats counts them: the usage on every assistant line
    // (one reply is written as several lines, each repeating it), each line once even if a resumed
    // session copied it into another file. Matches stats-cache.json day for day.
    const u = m.usage
    const lineId = d.uuid || `${m.id}:${d.timestamp}`
    if (u && !this.seenLine.has(lineId)) {
      this.seenLine.add(lineId)
      const n = [u.input_tokens, u.output_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens].map((x) => x || 0)
      this.tokens.input += n[0]
      this.tokens.output += n[1]
      this.tokens.cacheRead += n[2]
      this.tokens.cacheWrite += n[3]
      const sum = n[0] + n[1] + n[2] + n[3]
      if (real) bump(this.models, prettyModel(m.model), sum)
      bump(this.tokensByDay, dayKey(t), sum)
    }

    // replies and thinking time are per reply, not per line
    const id = m.id || d.requestId || d.uuid
    if (id && !this.seenMsg.has(id)) {
      this.seenMsg.add(id)
      if (real) this.replies++
      if (typeof d.thinkingDurationMs === 'number') this.thinkingMs += d.thinkingDurationMs
    }

    if (!Array.isArray(m.content)) return
    for (const b of m.content) {
      if (b?.type !== 'tool_use' || !b.id || this.seenTool.has(b.id)) continue
      this.seenTool.add(b.id)
      this.onTool(String(b.name || ''), b.input || {}, s?.project ?? null)
    }
  }

  private onTool(name: string, input: any, project: string | null) {
    if (INTERNAL_TOOLS.has(name)) return
    this.toolCalls++
    if (name.startsWith('mcp__')) {
      const server = name.split('__')[1] || 'mcp'
      bump(this.mcp, server.replace(/^(plugin_|claude_ai_)/, '').replace(/_/g, ' '))
      bump(this.tools, 'MCP tools')
      return
    }
    bump(this.tools, name)
    if (name === 'Agent' || name === 'Task') this.subagents++
    if (name === 'Skill' && input.skill) bump(this.skills, String(input.skill))
    if (name === 'Bash' && typeof input.command === 'string') {
      const w = firstCommand(input.command)
      if (w) bump(this.bash, w)
    }
    const path = input.file_path || input.notebook_path
    if ((name === 'Edit' || name === 'Write' || name === 'MultiEdit' || name === 'NotebookEdit') && typeof path === 'string') {
      bump(this.files, baseName(path))
      const lang = codeLanguageOf(path)
      if (lang) {
        if (!this.langs.has(lang)) this.langs.set(lang, new Set())
        this.langs.get(lang)!.add(path)
        if (project) {
          if (!this.projectLangs.has(project)) this.projectLangs.set(project, new Map())
          bump(this.projectLangs.get(project)!, lang)
        }
      }
      const body = name === 'Write' ? input.content : input.new_string
      if (typeof body === 'string' && body) this.linesWritten += body.split('\n').length
      if (Array.isArray(input.edits))
        for (const e of input.edits) if (typeof e?.new_string === 'string') this.linesWritten += e.new_string.split('\n').length
    }
  }

  finish(): Stats {
    // sessions -> durations, projects
    const projects = new Map<string, ProjectStat & { _days: Set<string> }>()
    let totalMs = 0
    let longest: SessionStat | null = null
    let sessionCount = 0
    for (const [id, s] of this.sessions) {
      if (!s.prompts) continue
      sessionCount++
      s.times.sort((a, b) => a - b)
      let ms = 0
      for (let i = 1; i < s.times.length; i++) {
        const g = s.times[i] - s.times[i - 1]
        if (g < GAP_MS) ms += g
      }
      totalMs += ms
      const day = dayKey(new Date(s.times[0]))
      let p = projects.get(s.project)
      if (!p) {
        p = { name: s.project, prompts: 0, sessions: 0, hours: 0, firstDay: day, topLanguage: null, _days: new Set() }
        projects.set(s.project, p)
      }
      p.prompts += s.prompts
      p.sessions++
      p.hours += ms / 3.6e6
      if (day < p.firstDay) p.firstDay = day
      const minutes = Math.round(ms / 60000)
      if (!longest || minutes > longest.minutes)
        longest = { title: this.titles.get(id) ?? null, project: s.project, prompts: s.prompts, minutes, day }
    }
    const projectList = [...projects.values()]
      .sort((a, b) => b.prompts - a.prompts)
      .slice(0, 10)
      .map(({ _days, ...p }) => {
        const l = this.projectLangs.get(p.name)
        return { ...p, hours: Math.round(p.hours * 10) / 10, topLanguage: l ? top(l, 1)[0]?.name ?? null : null }
      })

    // ---- merge stats-cache (full-year totals) with the detailed chats ----
    const Y = String(this.year)
    const cache = mergeCaches(this.caches, Y)
    const detailFrom = this.firstEver ? dayKey(new Date(this.firstEver)) : null
    const allDays = new Set([...this.days.keys(), ...[...cache.days.entries()].filter(([, v]) => v.messages > 0).map(([k]) => k)])
    let tk = { ...this.tokens, total: this.tokens.input + this.tokens.output + this.tokens.cacheRead + this.tokens.cacheWrite }
    let models = top(this.models, 5)
    let hours = Math.round(totalMs / 3.6e6)
    let hoursEstimated = false
    if (cache.any) {
      // tokens from chats newer than the cache's last update still count
      let fresh = 0
      for (const [d, n] of this.tokensByDay) if (d > cache.lastComputed) fresh += n
      const ct = cache.tokens
      const cTotal = ct.input + ct.output + ct.cacheRead + ct.cacheWrite
      if (cTotal + fresh > tk.total) {
        const f = cTotal ? (cTotal + fresh) / cTotal : 1
        tk = { input: ct.input * f, output: ct.output * f, cacheRead: ct.cacheRead * f, cacheWrite: ct.cacheWrite * f, total: cTotal + fresh }
        tk = { ...tk, input: Math.round(tk.input), output: Math.round(tk.output), cacheRead: Math.round(tk.cacheRead), cacheWrite: Math.round(tk.cacheWrite) }
        models = top(cache.models, 5)
      }
      if (detailFrom) {
        let inWindow = 0
        for (const [d, v] of cache.days) if (d >= detailFrom) inWindow += v.messages
        const ratio = inWindow ? cache.messages / inWindow : 1
        if (ratio > 1.15 && hours) {
          hours = Math.round(hours * ratio)
          hoursEstimated = true
        }
      }
      if (cache.longest && (!longest || cache.longest.messages > (longest.messages ?? 0))) {
        const s = this.sessions.get(cache.longest.id)
        longest = {
          title: this.titles.get(cache.longest.id) ?? null,
          project: s?.project ?? longest?.project ?? '',
          prompts: s?.prompts ?? 0,
          minutes: 0,
          day: cache.longest.day,
          messages: cache.longest.messages,
        }
      }
    }

    // streak
    const dayList = [...allDays].sort()
    let best = { days: 0, from: '', to: '' }
    let run = 0
    let runStart = ''
    let prev = 0
    for (const k of dayList) {
      const t = Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10))
      if (run && t - prev === 86400000) run++
      else {
        run = 1
        runStart = k
      }
      prev = t
      if (run > best.days) best = { days: run, from: runStart, to: k }
    }
    let busiest: Stats['busiestDay'] = null
    if (cache.any) {
      for (const [day, v] of cache.days) if (!busiest || v.messages > busiest.count) busiest = { day, count: v.messages, unit: 'messages' }
    } else for (const [day, n] of this.days) if (!busiest || n > busiest.count) busiest = { day, count: n, unit: 'prompts' }

    const eras: Stats['eras'] = []
    this.monthProject.forEach((m, month) => {
      const t = top(m, 1)[0]
      if (t) eras.push({ month, project: t.name })
    })

    const fileTop = top(this.files, 1)[0] ?? null
    const firstEver = [this.firstEver ? dayKey(new Date(this.firstEver)) : null, cache.first].filter(Boolean).sort()[0] ?? null
    const base: Omit<Stats, 'persona' | 'commitMessage'> = {
      v: 1,
      year: this.year,
      generatedAt: new Date().toISOString(),
      firstEverDay: firstEver,
      detailFrom,
      fullYear: cache.any,
      sessions: Math.max(sessionCount, cache.sessions),
      prompts: this.prompts,
      messages: cache.any ? Math.max(cache.messages, this.prompts + this.replies) : this.prompts + this.replies,
      wordsTyped: this.words,
      avgPromptWords: median(this.promptLens),
      claudeReplies: this.replies,
      hours,
      hoursEstimated,
      thinkingMinutes: Math.round(this.thinkingMs / 60000),
      tokens: tk,
      models,
      activeDays: allDays.size,
      longestStreak: best,
      busiestDay: busiest,
      hourly: this.hourly,
      weekday: this.weekday,
      monthly: this.monthly,
      peakHour: this.hourly.indexOf(Math.max(...this.hourly)),
      toolCalls: Math.max(this.toolCalls, cache.tools),
      tools: top(this.tools, 8),
      bash: top(this.bash, 6),
      linesWritten: this.linesWritten,
      filesTouched: this.files.size,
      topFile: fileTop,
      languages: top(new Map([...this.langs].map(([l, files]) => [l, files.size])), 6),
      languageCount: this.langs.size,
      subagents: Math.max(this.subagents, this.agentRuns),
      skills: top(this.skills, 5),
      slashCommands: top(this.slash, 5),
      mcpServers: top(this.mcp, 5),
      interrupts: this.interrupts,
      projects: projectList,
      longestSession: longest,
      topWords: top(this.wordCounts, 12),
      vibes: this.vibes,
      eras,
    }
    const persona = pickPersona(base)
    return { ...base, persona, commitMessage: commitMessage(base, persona) }
  }
}

interface StatsCache {
  lastComputedDate?: string
  firstSessionDate?: string
  totalSessions?: number
  totalMessages?: number
  dailyActivity: { date: string; messageCount?: number; sessionCount?: number; toolCallCount?: number }[]
  dailyModelTokens?: { date: string; tokensByModel: Record<string, number> }[]
  modelUsage?: Record<string, { inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number }>
  longestSession?: { sessionId: string; messageCount: number; timestamp: string }
}

// Sum one or more stats caches (e.g. root + a normal user) for one year.
function mergeCaches(caches: StatsCache[], Y: string) {
  const out = {
    any: caches.length > 0,
    days: new Map<string, { messages: number }>(),
    messages: 0,
    sessions: 0,
    tools: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    models: new Map<string, number>(),
    longest: null as null | { id: string; messages: number; day: string },
    lastComputed: '',
    first: null as string | null,
  }
  for (const c of caches) {
    const wholeCacheInYear = (c.firstSessionDate ?? '').startsWith(Y) && (c.lastComputedDate ?? Y).startsWith(Y)
    if (c.lastComputedDate && c.lastComputedDate > out.lastComputed) out.lastComputed = c.lastComputedDate
    const f = c.firstSessionDate?.slice(0, 10)
    if (f && (!out.first || f < out.first)) out.first = f
    let msgs = 0
    let sess = 0
    for (const d of c.dailyActivity) {
      if (!d.date?.startsWith(Y)) continue
      const v = out.days.get(d.date) ?? { messages: 0 }
      v.messages += d.messageCount ?? 0
      out.days.set(d.date, v)
      msgs += d.messageCount ?? 0
      sess += d.sessionCount ?? 0
      out.tools += d.toolCallCount ?? 0
    }
    out.messages += wholeCacheInYear && c.totalMessages ? Math.max(c.totalMessages, msgs) : msgs
    out.sessions += wholeCacheInYear && c.totalSessions ? Math.max(c.totalSessions, sess) : sess
    if (wholeCacheInYear && c.modelUsage) {
      for (const [id, u] of Object.entries(c.modelUsage)) {
        const n = [u.inputTokens, u.outputTokens, u.cacheReadInputTokens, u.cacheCreationInputTokens].map((x) => x || 0)
        out.tokens.input += n[0]
        out.tokens.output += n[1]
        out.tokens.cacheRead += n[2]
        out.tokens.cacheWrite += n[3]
        bump(out.models, prettyModel(id), n[0] + n[1] + n[2] + n[3])
      }
    } else {
      // only daily totals are known for part of a year: count them all as cache reads (the bulk in practice)
      for (const d of c.dailyModelTokens ?? []) {
        if (!d.date?.startsWith(Y)) continue
        for (const [id, n] of Object.entries(d.tokensByModel)) {
          out.tokens.cacheRead += n
          bump(out.models, prettyModel(id), n)
        }
      }
    }
    const l = c.longestSession
    if (l && l.timestamp?.startsWith(Y) && (!out.longest || l.messageCount > out.longest.messages))
      out.longest = { id: l.sessionId, messages: l.messageCount, day: l.timestamp.slice(0, 10) }
  }
  return out
}

// A typed line, not a pasted log, stack trace, JSON blob or table.
function isProse(line: string): boolean {
  const l = line.trim()
  if (!l) return false
  if (/^[\s{}\[\]"',:|+-]/.test(l) || /":\s*["\d{[]|=>|\bat\s+[\w.$]+\(|^\d{4}-\d\d-\d\d/.test(l)) return false
  const letters = (l.match(/[a-z\s]/gi) ?? []).length
  return letters / l.length > 0.82
}

function median(xs: number[]): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

function prettyModel(id: string): string {
  const m = id.match(/claude-(?:(\d+)-(\d+)-)?(opus|sonnet|haiku|fable)-?(\d+)?(?:-(\d+))?/i)
  if (!m) return id
  const fam = m[3][0].toUpperCase() + m[3].slice(1)
  const ver = m[1] ? `${m[1]}.${m[2]}` : m[4] ? (m[5] && m[5].length <= 2 ? `${m[4]}.${m[5]}` : m[4]) : ''
  return ver ? `${fam} ${ver}` : fam
}

function firstCommand(cmd: string): string | null {
  // take the last segment after `cd x &&`, skip env assignments and sudo
  const parts = cmd.split(/&&|\|\||;|\n/).map((p) => p.trim()).filter(Boolean)
  for (const raw of parts) {
    // drop leading VAR=value assignments (values may be quoted and contain spaces)
    const seg = raw.replace(/^(?:(?:export\s+)?[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s*)+/, '').trim()
    if (!seg || /^(cd|export|set|source|\.|#)(\s|$)/.test(seg)) continue
    const words = seg.split(/\s+/).filter((w) => w !== 'sudo' && w !== 'time' && w !== 'env')
    const w = words[0]?.replace(/^.*\//, '')
    if (w && /^[a-z][\w.+-]*$/i.test(w)) return w
  }
  return null
}
