import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { sound } from '../lib/sound'

export type LandingState = { kind: 'idle' } | { kind: 'reading'; pct: number } | { kind: 'error'; message: string }

const OS = /Mac/i.test(navigator.userAgent) ? 'mac' : /Win/i.test(navigator.userAgent) ? 'win' : 'linux'
const HIDDEN_TIP: Record<string, string> = {
  mac: 'Hidden folder? Press ⌘ + Shift + . in the picker.',
  win: 'Paste %USERPROFILE%\\.claude into the picker address bar.',
  linux: 'Hidden folder? Press Ctrl + H in the picker.',
}
const QUIPS = ['counting your prompts', 'finding your 2am sessions', 'ranking your projects', 'measuring how polite you were', 'printing your receipt']
const CMD = 'npx rewound-cli'

function useTyped(text: string, d: number, speed = 45) {
  const [n, setN] = useState(0)
  useEffect(() => {
    let id = 0
    const t = setTimeout(() => (id = window.setInterval(() => setN((v) => (v >= text.length ? (clearInterval(id), v) : v + 1)), speed)), d)
    return () => {
      clearTimeout(t)
      clearInterval(id)
    }
  }, [text, d, speed])
  return text.slice(0, n)
}

export function Landing({ state, onFiles, onDrop, onDemo }: {
  state: LandingState
  onFiles: (files: File[]) => void
  onDrop: (dt: DataTransfer) => void
  onDemo: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [copied, setCopied] = useState(false)
  const mobile = matchMedia('(pointer: coarse)').matches && innerWidth < 800
  const year = new Date().getFullYear()
  const typed = useTyped(`rewound --year ${year}`, 300)
  const bar = state.kind === 'reading' ? Math.round(state.pct / 4) : 0
  const [look, setLook] = useState<string>(() => localStorage.getItem('rewound-look') || 'term')
  const [snd, setSnd] = useState(sound.on)
  const pick = (l: string) => {
    setLook(l)
    localStorage.setItem('rewound-look', l)
  }

  return (
    <div className="landing">
      <header className="l-head">
        <span className="l-brand">rewound<span className="ps">_</span></span>
        <span className="tag">unofficial · for Claude Code users</span>
      </header>

      <main className="l-main">
        <div className="l-left">
        <div className="l-term">
          <div className="l-cmd">
            <span className="ps">$</span> {typed}
            <span className="cur" />
          </div>
          <motion.div className="l-logo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2, duration: 0.4 }}>
            <div className="l-year">{year}</div>
            <div className="l-word">REWOUND</div>
          </motion.div>
          <motion.p className="l-sub" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 }}>
            Your year with Claude Code, printed out. Messages, tokens, peak hours, top projects, the persona you earned, and a receipt to share.
          </motion.p>
        </div>

        <div className="l-or">
          <span>or in your terminal:</span>
          <button
            className="l-copy"
            onClick={() => {
              navigator.clipboard.writeText(CMD)
              setCopied(true)
              setTimeout(() => setCopied(false), 1800)
            }}
          >
            <span className="ps">$</span> {CMD}
            <small>{copied ? 'copied' : 'copy'}</small>
          </button>
        </div>

        <section className="l-facts">
          <div>
            <b>// private</b>
            Your files never leave your browser. No upload, no server, no account.
          </div>
          <div>
            <b>// shareable</b>
            Save your receipt as an image. Only totals, never prompts or code. Project names hidden by default.
          </div>
          <div>
            <b>// full year</b>
            Uses Claude Code's own stats file, so your totals go back to day one.
          </div>
        </section>
        </div>
        <motion.div className="ticket-wrap" initial={{ y: 40, opacity: 0, rotate: 1 }} animate={{ y: 0, opacity: 1, rotate: -1 }} transition={{ delay: 1.9, duration: 0.7, ease: [0.2, 0.9, 0.1, 1] }}>
          {state.kind === 'reading' ? (
            <div className="ticket">
              <div className="t-top">
                <span>NOW PRINTING</span>
                <span>{state.pct}%</span>
              </div>
              <div className="t-h">{QUIPS[Math.min(QUIPS.length - 1, Math.floor(state.pct / 20))]}…</div>
              <div className="t-bar">
                [{'#'.repeat(bar)}
                {'.'.repeat(25 - bar)}]
              </div>
              <div className="t-small">read on your device · nothing uploaded</div>
            </div>
          ) : mobile ? (
            <div className="ticket">
              <div className="t-top">
                <span>ADMIT ONE</span>
                <span>{year}</span>
              </div>
              <div className="t-h">Open this on your computer.</div>
              <div className="t-small">Your Claude Code history lives on the machine you code on.</div>
              <button className="t-btn ghost" onClick={onDemo}>
                watch a demo →
              </button>
            </div>
          ) : (
            <div
              className={`ticket drop ${over ? 'over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(true)
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setOver(false)
                onDrop(e.dataTransfer)
              }}
            >
              <div className="t-top">
                <span>ADMIT ONE</span>
                <span>NO. {year}</span>
              </div>
              <div className="t-h">
                Drop your <em>.claude</em> folder here.
              </div>
              <button className="t-btn" onClick={() => input.current?.click()}>
                Choose folder
              </button>
              <input
                ref={input}
                type="file"
                hidden
                multiple
                {...({ webkitdirectory: '', directory: '' } as object)}
                onChange={(e) => e.target.files && onFiles([...e.target.files])}
              />
              <div className="t-small">
                It lives at <code>{OS === 'win' ? 'C:\\Users\\you\\.claude' : '~/.claude'}</code>. {HIDDEN_TIP[OS]} More than one user (like root)? Drop all the .claude folders together.
              </div>
              {state.kind === 'error' && <div className="t-err">{state.message}</div>}
              <div className="t-looks">
                <span>print style:</span>
                <button className={look === 'paper' ? 'on' : ''} onClick={() => pick('paper')}>
                  paper
                </button>
                <button className={look === 'term' ? 'on' : ''} onClick={() => pick('term')}>
                  terminal
                </button>
                <span className="t-hint">you can switch any time</span>
              </div>
              <div className="t-looks">
                <span>sound:</span>
                <button className={!snd ? 'on' : ''} onClick={() => (sound.set(false), setSnd(false))}>
                  off
                </button>
                <button className={`snd-on ${snd ? 'on' : ''}`} onClick={() => (sound.set(true), setSnd(true))}>
                  ♪ on
                </button>
                <span className="t-hint">music + printer noises</span>
              </div>
              <div className="t-tear" />
              <button className="t-demo" onClick={onDemo}>
                just looking? watch a demo →
              </button>
            </div>
          )}
        </motion.div>

      </main>
      <footer className="l-foot">rewound is a fan project · not affiliated with or endorsed by Anthropic</footer>
    </div>
  )
}
