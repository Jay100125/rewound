import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { toPng } from 'html-to-image'
import type { Stats } from '../parser/types'
import { redact } from '../shared/codec'
import { compact, fmt, hourLabel, prettyDay } from '../shared/format'
import { sfx } from '../lib/sound'

type Line = [qty: string, item: string] | 'rule' | [label: string, value: string, kind: 'kv' | 'total']

export function ShareBox({ s, shared }: { s: Stats; shared: boolean; look?: 'paper' | 'term' }) {
  const [hide, setHide] = useState(!shared)
  const [note, setNote] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const view = shared ? s : redact(s, hide)
  const flash = (t: string) => {
    setNote(t)
    setTimeout(() => setNote(''), 2200)
  }

  // "print" the bill: once it lands, roll it slowly to the total
  useEffect(() => {
    sfx.printer(1.5)
    const el = scroller.current
    if (!el) return
    let raf = 0
    const start = performance.now() + 1500
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 4200))
      el.scrollTop = (el.scrollHeight - el.clientHeight) * (1 - Math.pow(1 - t, 3))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const stop = () => cancelAnimationFrame(raf)
    el.addEventListener('wheel', stop, { once: true })
    el.addEventListener('touchstart', stop, { once: true })
    return stop
  }, [])

  const png = () => toPng(ref.current!, { pixelRatio: 3, cacheBust: true, style: { transform: 'none' } })
  const save = async () => {
    if (!ref.current) return
    const a = document.createElement('a')
    a.href = await png()
    a.download = `rewound-${s.year}-receipt.png`
    a.click()
    sfx.kaching()
    flash('Saved!')
  }
  // copy the picture itself, ready to paste into X, WhatsApp, Slack...
  const copyImage = async () => {
    if (!ref.current) return
    try {
      const blob = await (await fetch(await png())).blob()
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      sfx.kaching()
      flash('Image copied, paste it anywhere')
    } catch {
      flash('Copy not allowed here, use Save')
    }
  }
  const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write

  const tk = compact(view.tokens.total)
  const v = view
  const from = v.firstEverDay && v.firstEverDay > `${v.year}-01-01` ? prettyDay(v.firstEverDay) : 'Jan 1'
  const to = prettyDay(v.generatedAt.slice(0, 10))
  const lines: Line[] = [
    ...(v.fullYear ? [[fmt(v.messages), 'MESSAGES'] as Line] : []),
    [fmt(v.prompts), 'PROMPTS TYPED'],
    [fmt(v.sessions), 'SESSIONS'],
    [fmt(v.activeDays), 'ACTIVE DAYS'],
    [fmt(v.longestStreak.days), 'DAY STREAK'],
    [`${tk.num}${tk.unit ? ' ' + tk.unit.slice(0, 3).toUpperCase() : ''}`, 'TOKENS'],
    [fmt(v.linesWritten), 'LINES WRITTEN'],
    [fmt(v.toolCalls), 'ACTIONS BY CLAUDE'],
    ...(v.subagents ? [[fmt(v.subagents), 'SUBAGENTS'] as Line] : []),
    'rule',
    ['TOP PROJECT', v.projects[0]?.name ?? '—', 'kv'],
    ['TOP LANGUAGE', v.languages[0]?.name ?? '—', 'kv'],
    ['MAIN MODEL', v.models[0]?.name ?? '—', 'kv'],
    ['PEAK HOUR', hourLabel(v.peakHour), 'kv'],
    ...(v.bash[0] ? [['FAVE COMMAND', v.bash[0].name, 'kv'] as Line] : []),
    'rule',
    ...(v.interrupts ? [['ESC PRESSES', fmt(v.interrupts), 'kv'] as Line] : []),
    ...(v.vibes.bro ? [['"BRO"', `×${fmt(v.vibes.bro)}`, 'kv'] as Line] : []),
    ['TIP ("PLEASE")', `×${fmt(v.vibes.please)}`, 'kv'],
    ['SUBTOTAL', 'PRICELESS', 'kv'],
    'rule',
    ['TOTAL', v.persona.name.toUpperCase(), 'total'],
  ]

  return (
    <div className="sharebox">
      <div className="receipt-scroll no-tap" ref={scroller}>
        <motion.div ref={ref} className="receipt" initial={{ y: -600 }} animate={{ y: 0 }} transition={{ duration: 1.3, ease: [0.2, 0.9, 0.1, 1] }}>
          <div className="r-head">
            <div className="r-title">Rewound {s.year}</div>
            <div>a year with Claude Code</div>
            <div className="r-meta">
              <span>{from.toUpperCase()} – {to.toUpperCase()}</span>
              <span>ORDER #{String(v.sessions).padStart(4, '0')}</span>
            </div>
          </div>
          <div className="r-rule" />
          <div className="r-row r-cols">
            <span>QTY</span>
            <span>ITEM</span>
          </div>
          {lines.map((l, i) =>
            l === 'rule' ? (
              <div key={i} className="r-rule" />
            ) : l.length === 2 ? (
              <div key={i} className="r-row r-item">
                <span>{l[0]}</span>
                <span>{l[1]}</span>
              </div>
            ) : (
              <div key={i} className={`r-row ${l[2] === 'total' ? 'r-total' : ''}`}>
                <span>{l[0]}</span>
                <span>{l[1]}</span>
              </div>
            ),
          )}
          <div className="r-commit">git commit -m "{v.commitMessage}"</div>
          <div className="r-barcode" />
          <div className="r-thanks">THANK YOU FOR BUILDING WITH CLAUDE</div>
          <div className="r-get">get yours: <b>npx rewound-cli</b></div>
          <div className="r-foot">unofficial · not affiliated with Anthropic</div>
        </motion.div>
      </div>

      <div className="actions no-tap">
        {!shared && (
          <label className="toggle">
            <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
            Hide project & file names
          </label>
        )}
        <div className="btns">
          <button onClick={save}>Save receipt</button>
          {canCopy && <button onClick={copyImage}>Copy image</button>}
          {shared && (
            <a className="btn" href={location.pathname}>
              Make your own →
            </a>
          )}
        </div>
        <div className="note">{note}</div>
      </div>
    </div>
  )
}
