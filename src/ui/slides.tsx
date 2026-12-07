import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import type { Stats } from '../parser/types'
import { compact, fmt, hourLabel, monthName, prettyDay, WEEKDAYS } from '../shared/format'
import { ShareBox } from './ShareBox'
import { seedOf } from '../parser/persona'
import { tokenComparison } from '../shared/compare'
import { sfx } from '../lib/sound'

// One story, two complete looks. Every slide is written once with the primitives
// below; each primitive renders as receipt PAPER or as a TERMINAL.
export type Look = 'paper' | 'term'

export interface Slide {
  ms: number
  render: (n: number) => ReactNode
}

const ease = [0.2, 0.9, 0.1, 1] as const
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)

// ---------- animation helpers ----------

function Rise({ d = 0, children, className, style }: { d?: number; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <motion.div className={className} style={style} initial={{ y: 22, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: d, duration: 0.7, ease }}>
      {children}
    </motion.div>
  )
}

function useCount(to: number, d = 0) {
  const [v, setV] = useState(0)
  useEffect(() => {
    const c = animate(0, to, { duration: 1.5, delay: d, ease: [0.1, 0.8, 0.2, 1], onUpdate: setV })
    return () => c.stop()
  }, [to, d])
  return v
}

/** run a sound once, `sec` seconds after the slide mounts */
function useAfter(sec: number, f: () => void) {
  const fn = useRef(f)
  fn.current = f
  useEffect(() => {
    const t = window.setTimeout(() => fn.current(), sec * 1000)
    return () => clearTimeout(t)
  }, [sec])
}

function Typed({ text, d = 0, speed = 34 }: { text: string; d?: number; speed?: number }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    let id = 0
    let k = 0
    const start = window.setTimeout(() => {
      id = window.setInterval(() => {
        if (k >= text.length) return clearInterval(id)
        k++
        setN(k)
        if (text[k - 1] !== ' ') sfx.key()
      }, speed)
    }, d * 1000)
    return () => {
      clearTimeout(start)
      clearInterval(id)
    }
  }, [text, d, speed])
  return <>{text.slice(0, n)}</>
}

// ---------- primitives (each renders both looks) ----------

/** top of a slide: terminal = a typed $ command; paper = receipt header + label */
function Head({ look, n, cmd, label }: { look: Look; n: number; cmd: string; label: string }) {
  if (look === 'term')
    return (
      <div className="cmdline">
        <span className="ps">$</span> <Typed text={cmd} />
      </div>
    )
  return (
    <>
      <div className="ptop">
        <span>REWOUND</span>
        <span>NO. {String(n).padStart(4, '0')}</span>
      </div>
      <Rise className="pk">{label}</Rise>
    </>
  )
}

/** the hero number + its unit */
function Big({ look, to, text, unit, d = 0.3 }: { look: Look; to?: number; text?: string; unit: string; d?: number }) {
  const v = fmt(useCount(to ?? 0, d))
  const shown = text ?? v
  useAfter(to !== undefined ? d + 1.45 : d + 0.2, () => sfx.pop(look))
  if (look === 'term')
    return (
      <Rise d={d}>
        <div className="pix">{shown}</div>
        <div className="pix-sub">{unit.toUpperCase()}</div>
      </Rise>
    )
  const cut = shown.lastIndexOf(',')
  return (
    <Rise d={d}>
      <div className="snum">
        {cut > 0 ? (
          <>
            {shown.slice(0, cut + 1)}
            <em>{shown.slice(cut + 1)}</em>
          </>
        ) : (
          <em>{shown}</em>
        )}
      </div>
      <div className="punit">{unit}.</div>
    </Rise>
  )
}

/** supporting facts: terminal = "> " output lines; paper = a short paragraph */
function Lines({ look, items, d = 1 }: { look: Look; items: (ReactNode | false | null | undefined)[]; d?: number }) {
  const xs = items.filter(Boolean)
  if (look === 'term')
    return (
      <div className="outs">
        {xs.map((x, i) => (
          <Rise key={i} d={d + i * 0.15} className="out">
            &gt; {x}
          </Rise>
        ))}
      </div>
    )
  return (
    <Rise d={d} className="pp">
      {xs.map((x, i) => (
        <span key={i}>{x}. </span>
      ))}
    </Rise>
  )
}

/** ranked list with bars (projects, languages, words) */
function List({ look, rows, d = 0.4, unit = '' }: { look: Look; rows: { name: string; count: number }[]; d?: number; unit?: string }) {
  const max = rows[0]?.count || 1
  return (
    <ol className="rlist">
      {rows.map((r, j) => (
        <motion.li key={r.name} initial={{ x: -18, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: d + j * 0.14, duration: 0.5, ease }}>
          <div className="rrow">
            <b>{look === 'term' ? j + 1 : String(j + 1).padStart(2, '0')}</b>
            <span>{r.name}</span>
            <small>
              {fmt(r.count)}
              {unit}
            </small>
          </div>
          {look === 'term' && (
            <motion.div className="rbar" initial={{ scaleX: 0 }} animate={{ scaleX: r.count / max }} transition={{ delay: d + 0.1 + j * 0.14, duration: 0.7, ease }} />
          )}
        </motion.li>
      ))}
    </ol>
  )
}

/** badge: paper = rubber stamp; terminal = a boxed ascii badge */
function Badge({ look, lines, d, big }: { look: Look; lines: string[]; d: number; big?: boolean }) {
  useAfter(d + (look === 'paper' ? 0.12 : 0.1), () => sfx.stamp(look))
  if (look === 'term')
    return (
      <Rise d={d} className={`tbadge ${big ? 'big' : ''}`}>
        {lines.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </Rise>
    )
  const fit = (l: string, i: number) => (i === 1 && big ? { fontSize: `${Math.min(5, 32 / Math.max(6, l.length))}cqw` } : undefined)
  return (
    <motion.div
      className={`stamp ${big ? 'big' : ''}`}
      initial={{ scale: 2.4, opacity: 0, rotate: -30 }}
      animate={{ scale: 1, opacity: 1, rotate: -14 }}
      transition={{ delay: d, type: 'spring', stiffness: 380, damping: 18 }}
    >
      {lines.map((l, i) => (
        <span key={i} style={fit(l, i)}>
          {l}
        </span>
      ))}
    </motion.div>
  )
}

const Body = ({ children, center }: { children: ReactNode; center?: boolean }) => <div className={`body ${center ? 'center' : ''}`}>{children}</div>

// ---------- slides ----------

export function buildSlides(s: Stats, shared: boolean, look: Look): Slide[] {
  const out: Slide[] = []
  const add = (ms: number, render: (n: number) => ReactNode, when = true) => when && out.push({ ms, render })
  const since = s.firstEverDay && s.firstEverDay > `${s.year}-01-02` ? prettyDay(s.firstEverDay) : null
  const your = shared ? 'their' : 'your'
  const T = look === 'term'

  // 1. intro
  add(5200, (n) =>
    T ? (
      <Body center>
        <Head look={look} n={n} cmd={`npx rewound-cli --year ${s.year}`} label="" />
        <Lines look={look} d={1} items={[<><b className="ok">✓</b> read {shared ? 'a shared' : 'your'} .claude folder</>, <><b className="ok">✓</b> found {fmt(s.sessions)} sessions{since ? ` since ${since.toLowerCase()}` : ''}</>, <><b className="ok">✓</b> printing {your} year</>]} />
        <Rise d={2.2} className="logo">
          <div className="logo-year">{s.year}</div>
          <div className="logo-word">REWOUND</div>
        </Rise>
      </Body>
    ) : (
      <Body>
        <div className="ptop">
          <span>REWOUND</span>
          <span>NO. 0001</span>
        </div>
        <div className="pmain">
          <Rise d={0.2} className="masthead">
            Your <em>{s.year}</em>,<br />
            rewound.
          </Rise>
          <Rise d={0.8} className="pp">
            A year with Claude Code{since ? `, since ${since}` : ''}, printed and itemised.
          </Rise>
        </div>
        <Badge look={look} d={1.4} lines={['OFFICIAL', 'RECEIPT', `★ ${s.year} ★`]} />
      </Body>
    ),
  )

  // 2. messages
  const novels = s.wordsTyped / 90000
  add(5800, (n) => (
    <Body>
      <Head look={look} n={n} cmd="wc --messages ~/.claude" label={s.fullYear ? 'You and Claude traded' : 'This year you sent'} />
      <div className="main">
        <Big look={look} to={s.fullYear ? s.messages : s.prompts} unit={s.fullYear ? 'messages' : 'prompts'} />
        <Lines
          look={look}
          items={[
            s.fullYear && <><b>{fmt(s.prompts)}</b> typed by you</>,
            <><b>{fmt(s.wordsTyped)}</b> words, {novels >= 1 ? `about ${novels.toFixed(1)} novels` : `${pct(s.wordsTyped, 90000)}% of a novel`}</>,
            <>usually {s.avgPromptWords} words at a time</>,
          ]}
        />
      </div>
      <Badge look={look} d={1.8} lines={['CERTIFIED', 'BUILDER', `★ ${s.year} ★`]} />
    </Body>
  ))

  // 3. hours
  add(6200, (n) => (
    <Body>
      <Head look={look} n={n} cmd="uptime --with claude" label={`Time together${s.hoursEstimated ? ', roughly' : ''}`} />
      <div className="main">
        <Big look={look} to={s.hours} unit="hours" />
        <Lines
          look={look}
          items={[
            <><b>{fmt(s.sessions)}</b> sessions on <b>{s.activeDays}</b> days</>,
            s.thinkingMinutes > 30 && <><b>{(s.thinkingMinutes / 60).toFixed(1)} hrs</b> of Claude just thinking</>,
            s.longestSession && (s.longestSession.minutes > 30 || (s.longestSession.messages ?? 0) > 50) && (
              <>longest session: <b className="hl">{s.longestSession.title ?? s.longestSession.project}</b> ({s.longestSession.messages ? `${fmt(s.longestSession.messages)} messages` : `${(s.longestSession.minutes / 60).toFixed(1)} hrs`})</>
            ),
          ]}
        />
      </div>
    </Body>
  ))

  // 4. peak hour
  const night = s.hourly.slice(0, 5).reduce((a, b) => a + b, 0) + s.hourly[22] + s.hourly[23]
  const maxH = Math.max(1, ...s.hourly)
  add(6200, (n) => (
    <Body>
      <Head look={look} n={n} cmd="top --sort peak-hour" label={`${your === 'your' ? 'Your' : 'Their'} power hour`} />
      <div className="main">
        <Big look={look} text={hourLabel(s.peakHour)} unit="peak hour" />
        <div className="hours">
          {s.hourly.map((v, h) => (
            <motion.i key={h} className={h === s.peakHour ? 'peak' : ''} initial={{ scaleY: 0 }} animate={{ scaleY: Math.max(0.04, v / maxH) }} transition={{ delay: 0.8 + h * 0.03, duration: 0.5, ease }} />
          ))}
        </div>
        <div className="hours-axis">
          <span>12am</span>
          <span>6am</span>
          <span>12pm</span>
          <span>6pm</span>
          <span>11pm</span>
        </div>
        <Lines look={look} d={1.8} items={[<>{pct(night, s.prompts)}% of prompts after 10pm</>, <>favourite day: <b>{WEEKDAYS[s.weekday.indexOf(Math.max(...s.weekday))]}</b></>]} />
      </div>
    </Body>
  ))

  // 5. top projects
  add(6500, (n) => (
    <Body>
      <Head look={look} n={n} cmd="ls ~/projects --sort prompts | head -5" label="Top projects" />
      <div className="main">
        <List look={look} rows={s.projects.slice(0, 5).map((p) => ({ name: p.name, count: p.prompts }))} />
        <Rise d={1.4} className="note">
          prompts per project
        </Rise>
      </div>
    </Body>
  ), s.projects.length > 0)

  // 6. #1 project card
  add(7000, (n) => (
    <Body>
      <Head look={look} n={n} cmd={`cat ~/${s.projects[0]?.name ?? ''}/card`} label="Your #1, collected" />
      <div className="main">
        <ProjectCard s={s} look={look} />
      </div>
    </Body>
  ), s.projects.length > 0)

  // 7. languages
  add(6500, (n) => (
    <Body>
      <Head look={look} n={n} cmd="ls ~/code | sort --by language" label="Top languages" />
      <div className="main">
        <List look={look} rows={s.languages.slice(0, 5)} unit=" files" />
        <LangMix look={look} langs={s.languages} count={s.languageCount} />
        {s.topFile && <Lines look={look} d={1.6} items={[<>on repeat: <b className="hl">{s.topFile.name}</b>, edited {fmt(s.topFile.count)} times</>]} />}
      </div>
    </Body>
  ), s.languages.length > 0)

  // 8. tokens
  const tk = compact(s.tokens.total)
  const cmp = tokenComparison(s.tokens.total, seedOf(s))
  const cacheShare = s.tokens.total ? s.tokens.cacheRead / s.tokens.total : 0
  const m0 = s.models[0]
  const mTotal = s.models.reduce((a, m) => a + m.count, 0)
  add(6500, (n) => (
    <Body>
      <Head look={look} n={n} cmd="claude --count-tokens" label="Tokens processed" />
      <div className="main">
        <Big look={look} text={`${tk.num}${T && tk.unit ? tk.unit[0].toUpperCase() : ''}`} unit={tk.unit ? `${tk.unit} tokens` : 'tokens'} />
        <Lines
          look={look}
          items={[
            <>{cmp.text}</>,
            cacheShare >= 0.6 ? <>{Math.round(cacheShare * 100)}% of it was Claude rereading {your} code so it never lost the plot</> : <>Claude wrote <b>{fmt(s.tokens.output)}</b> tokens of its own</>,
            m0 && <>main model: <b className="hl">{m0.name}</b> ({pct(m0.count, mTotal)}%)</>,
          ]}
        />
      </div>
    </Body>
  ), s.tokens.total > 0)

  // 9. tools
  add(6500, (n) => (
    <Body>
      <Head look={look} n={n} cmd="history | grep claude | wc -l" label="Claude got to work" />
      <div className="main">
        <Big look={look} to={s.toolCalls} unit="actions" />
        <div className="table">
          {[
            ['lines written', fmt(s.linesWritten)],
            ['files touched', fmt(s.filesTouched)],
            ['subagents spawned', fmt(s.subagents)],
            ...(s.bash[0] ? [['most-run command', s.bash[0].name]] : []),
          ].map(([k, v], j) => (
            <Rise key={k} d={1 + j * 0.13} className="trow">
              <span>{k}</span>
              <b>{v}</b>
            </Rise>
          ))}
        </div>
      </div>
    </Body>
  ), s.toolCalls > 0)

  // 10. your words
  add(6500, (n) => (
    <Body>
      <Head look={look} n={n} cmd="grep -o '\w*' prompts | sort | uniq -c" label="In your own words" />
      <div className="main top">
        {T ? (
          <List look={look} rows={s.topWords.slice(0, 5)} unit="×" />
        ) : (
          <div className="pwords">
            {s.topWords.slice(0, 5).map((w, j) => (
              <Rise key={w.name} d={0.3 + j * 0.13} className={`pw pw${j}`}>
                {w.name}
                <sup>×{fmt(w.count)}</sup>
              </Rise>
            ))}
          </div>
        )}
        <Rise d={1.3} className="tags">
          {(['please', 'bro', 'no', 'again', 'thanks', 'wtf'] as const)
            .filter((k) => s.vibes[k] > 0)
            .slice(0, 4)
            .map((k) => (
              <span key={k}>
                "{k}" ×{fmt(s.vibes[k])}
              </span>
            ))}
        </Rise>
      </div>
    </Body>
  ), s.topWords.length > 0)

  // 11. streak
  add(6000, (n) => (
    <Body>
      <Head look={look} n={n} cmd="streak --longest" label="Longest streak" />
      <div className="main">
        <Big look={look} to={s.longestStreak.days} unit="days in a row" />
        <div className="dots">
          {Array.from({ length: Math.min(s.longestStreak.days, 31) }).map((_, j) => (
            <motion.i key={j} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.8 + j * 0.04, type: 'spring', stiffness: 400, damping: 15 }} />
          ))}
        </div>
        <Lines
          look={look}
          d={1.4}
          items={[
            s.longestStreak.days > 1 && <>{prettyDay(s.longestStreak.from)} → {prettyDay(s.longestStreak.to)}</>,
            s.busiestDay && <>busiest day: <b>{prettyDay(s.busiestDay.day)}</b>, {fmt(s.busiestDay.count)} {s.busiestDay.unit}</>,
            s.interrupts > 0 && <>you hit Esc on Claude <b>{fmt(s.interrupts)}</b> times. Fair</>,
          ]}
        />
      </div>
    </Body>
  ), s.longestStreak.days > 0)

  // 12. eras
  add(6000, (n) => (
    <Body>
      <Head look={look} n={n} cmd="git log --by-month" label="Your eras" />
      <div className="main top">
        <div className="eras">
          {s.eras.map((e, j) => (
            <motion.div key={e.month} className="era" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + j * 0.14, duration: 0.5, ease }}>
              <b>{monthName(e.month).toLowerCase()}</b>
              <span>
                the <em>{e.project}</em> era
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </Body>
  ), s.eras.length >= 2)

  // 13. persona
  const pname = s.persona.name.replace(/^The /, '')
  add(7200, (n) => (
    <Body>
      <Head look={look} n={n} cmd="whoami" label="Your Claude Code persona" />
      <div className="main">
        <Rise d={0.5} className="pname" style={{ fontSize: `${fitWord(T ? pname : s.persona.name, T ? 0.9 : 0.56, T ? 12 : 17)}cqw` }}>
          {T ? pname.toUpperCase() : s.persona.name}
        </Rise>
        <Lines look={look} d={1.1} items={[s.persona.line.replace(/\.$/, '')]} />
      </div>
      <Badge look={look} d={1.7} big lines={['CERTIFIED', pname.toUpperCase(), `★ ${s.year} ★`]} />
    </Body>
  ))

  // 14. commit message
  const hash = ((s.prompts * 2654435761) >>> 0).toString(16).slice(0, 7)
  add(7000, (n) =>
    T ? (
      <Body center>
        <div className="cmdline">
          <span className="ps">$</span> <Typed text={`git commit -m "${s.commitMessage}"`} />
        </div>
        <Lines
          look={look}
          d={2.4}
          items={[
            <>[main {hash}] {s.commitMessage}</>,
            <>1 year changed, <b className="ok">{fmt(s.linesWritten)} insertions(+)</b>, <b className="hl">{fmt(s.interrupts)} esc(-)</b></>,
          ]}
        />
      </Body>
    ) : (
      <Body>
        <Head look={look} n={n} cmd="" label="Your year as a commit message" />
        <div className="main">
          <Rise d={0.3} className="quote">
            “<Typed text={s.commitMessage} d={0.5} />”
          </Rise>
          <Rise d={2.2} className="pp">
            commit {hash} · 1 year changed · {fmt(s.linesWritten)} insertions
          </Rise>
        </div>
      </Body>
    ),
  )

  // 15. receipt
  out.push({ ms: 1e9, render: () => <ShareBox s={s} shared={shared} look={look} /> })
  return out
}

function ProjectCard({ s, look }: { s: Stats; look: Look }) {
  const p = s.projects[0]
  const ref = useRef<HTMLDivElement>(null)
  const mx = useMotionValue(0.5)
  const my = useMotionValue(0.5)
  const rx = useTransform(my, [0, 1], [10, -10])
  const ry = useTransform(mx, [0, 1], [-12, 12])
  const share = pct(p.prompts, s.prompts)
  const rarity = share >= 40 ? 'LEGENDARY' : share >= 20 ? 'EPIC' : 'RARE'
  return (
    <motion.div
      ref={ref}
      className="pcard no-tap"
      style={{ rotateX: rx, rotateY: ry }}
      initial={{ y: 50, opacity: 0, rotate: look === 'paper' ? 6 : 0 }}
      animate={{ y: 0, opacity: 1, rotate: look === 'paper' ? -2 : 0 }}
      transition={{ delay: 0.3, duration: 0.9, ease }}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect()
        mx.set((e.clientX - r.left) / r.width)
        my.set((e.clientY - r.top) / r.height)
      }}
      onPointerLeave={() => {
        mx.set(0.5)
        my.set(0.5)
      }}
    >
      <div className="pc-head">
        <span>PROJECT CARD</span>
        <span>#001</span>
      </div>
      <div className="pc-name" style={{ fontSize: `${Math.min(look === 'term' ? 9.4 : 13, (look === 'term' ? 62 : 88) / Math.max(4, p.name.length))}cqw` }}>
        {p.name}
      </div>
      <div className="pc-grid">
        <div>
          <b>{fmt(p.prompts)}</b>prompts
        </div>
        <div>
          <b>{fmt(p.hours)}</b>hours
        </div>
        <div>
          <b>{fmt(p.sessions)}</b>sessions
        </div>
        <div>
          <b>{p.topLanguage ?? '—'}</b>language
        </div>
      </div>
      <div className="pc-foot">
        {share}% of your prompts · since {prettyDay(p.firstDay)}
      </div>
      <div className="pc-stamp">{rarity}</div>
    </motion.div>
  )
}

// size a headline so its longest word fits on one line (pixel fonts are wide)
function fitWord(text: string, emPerChar: number, max: number) {
  const longest = Math.max(...text.split(/\s+/).map((w) => w.length), 1)
  return Math.min(max, 84 / (longest * emPerChar))
}

function LangMix({ look, langs, count }: { look: Look; langs: { name: string; count: number }[]; count?: number }) {
  if (langs.length < 2) return null
  const total = langs.reduce((a, l) => a + l.count, 0)
  return (
    <Rise d={1.2} className="mix">
      <div className="mix-bar">
        {langs.map((l, i) => (
          <motion.i key={l.name} className={`m${i}`} initial={{ flexGrow: 0 }} animate={{ flexGrow: l.count / total }} transition={{ delay: 1.3 + i * 0.08, duration: 0.6 }} />
        ))}
      </div>
      <div className="mix-cap">
        {look === 'term' ? '> ' : ''}
        {count ?? langs.length} languages this year · {Math.round((langs[0].count / total) * 100)}% {langs[0].name}
      </div>
    </Rise>
  )
}
