/// <reference lib="webworker" />
import { Aggregator } from '../parser/aggregate'

// Runs off the main thread. Files are streamed line by line, so a 2 GB history
// never sits in memory at once. Nothing here touches the network.

export type In = { files: File[]; year: number }
export type Out =
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'done'; stats: ReturnType<Aggregator['finish']> }
  | { kind: 'error'; message: string }

self.onmessage = async (e: MessageEvent<In>) => {
  const { files, year } = e.data
  const post = (m: Out) => (self as unknown as Worker).postMessage(m)
  try {
    const agg = new Aggregator(year)
    const total = files.reduce((n, f) => n + f.size, 0)
    let done = 0
    let lastPost = 0
    for (const f of files) {
      if (f.name === 'stats-cache.json') {
        agg.addStatsCache(await f.text())
        done += f.size
        continue
      }
      const reader = f.stream().pipeThrough(new TextDecoderStream()).getReader()
      // pending pieces of a line that spans chunks (some records are tens of MB)
      let pending: string[] = []
      let fileDone = 0
      for (;;) {
        const { value, done: end } = await reader.read()
        if (end) break
        fileDone += value.length
        let start = 0
        let i: number
        while ((i = value.indexOf('\n', start)) >= 0) {
          const piece = value.slice(start, i)
          agg.addLine(pending.length ? pending.join('') + piece : piece)
          pending = []
          start = i + 1
        }
        if (start < value.length) pending.push(value.slice(start))
        const now = performance.now()
        if (now - lastPost > 120) {
          lastPost = now
          post({ kind: 'progress', done: done + Math.min(fileDone, f.size), total })
        }
      }
      if (pending.length) agg.addLine(pending.join(''))
      done += f.size
    }
    post({ kind: 'done', stats: agg.finish() })
  } catch (err) {
    post({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
