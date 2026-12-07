import { useEffect, useState } from 'react'
import type { Stats } from './parser/types'
import { decodeStats } from './shared/codec'
import { filesFromDrop, pickTranscripts } from './lib/collect'
import { Landing, type LandingState } from './ui/Landing'
import { Story } from './ui/Story'
import { DEMO } from './demo'
import type { Out } from './worker/parse.worker'

const fromHash = () => {
  const m = location.hash.match(/[#&]d=([^&]+)/)
  return m ? decodeStats(m[1]) : null
}

export default function App() {
  const [shared, setShared] = useState<Stats | null>(fromHash)
  const [mine, setMine] = useState<Stats | null>(null)
  const [state, setState] = useState<LandingState>({ kind: 'idle' })

  // started by `npx rewound-cli`: the local server hands over the stats it just read
  useEffect(() => {
    fetch('./stats.json', { cache: 'no-store' })
      .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null))
      .then((st: Stats | null) => st?.v === 1 && setMine(st))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const h = () => setShared(fromHash())
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])

  const run = (files: File[]) => {
    if (!files.length) {
      setState({ kind: 'error', message: "No Claude Code chats found in that folder. Pick the .claude folder in your home folder." })
      return
    }
    setState({ kind: 'reading', pct: 0 })
    const w = new Worker(new URL('./worker/parse.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<Out>) => {
      const m = e.data
      if (m.kind === 'progress') setState({ kind: 'reading', pct: Math.min(99, Math.round((m.done / m.total) * 100)) })
      else {
        w.terminate()
        if (m.kind === 'error') setState({ kind: 'error', message: `Something went wrong reading your files: ${m.message}` })
        else if (!m.stats.prompts) setState({ kind: 'error', message: `No prompts from ${m.stats.year} in that folder yet.` })
        else {
          setState({ kind: 'idle' })
          setMine(m.stats)
        }
      }
    }
    w.postMessage({ files, year: new Date().getFullYear() })
  }

  const exit = () => {
    setMine(null)
    if (shared) {
      history.replaceState(null, '', location.pathname)
      setShared(null)
    }
  }

  if (mine) return <Story stats={mine} onExit={exit} shared={false} />
  if (shared) return <Story stats={shared} onExit={exit} shared={true} />
  return (
    <Landing
      state={state}
      onFiles={(f) => run(pickTranscripts(f))}
      onDrop={async (dt) => run(await filesFromDrop(dt))}
      onDemo={() => setMine(DEMO)}
    />
  )
}
