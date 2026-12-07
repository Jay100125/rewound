import LZ from 'lz-string'
import type { Stats } from '../parser/types'

// Stats travel inside the URL fragment (#d=...). Fragments are never sent to a server,
// so a share link works with zero backend and zero storage.

export const encodeStats = (s: Stats) => LZ.compressToEncodedURIComponent(JSON.stringify(s))

export function decodeStats(raw: string): Stats | null {
  try {
    const json = LZ.decompressFromEncodedURIComponent(raw)
    if (!json) return null
    const s = JSON.parse(json)
    return s && s.v === 1 && typeof s.prompts === 'number' ? (s as Stats) : null
  } catch {
    return null
  }
}

// What a share link carries: user can hide names of projects, files and sessions.
export function redact(s: Stats, hideNames: boolean): Stats {
  if (!hideNames) return s
  const alias = new Map<string, string>()
  const name = (n: string) => {
    if (!alias.has(n)) alias.set(n, `Project ${String.fromCharCode(65 + alias.size)}`)
    return alias.get(n)!
  }
  return {
    ...s,
    projects: s.projects.map((p) => ({ ...p, name: name(p.name) })),
    eras: s.eras.map((e) => ({ ...e, project: name(e.project) })),
    longestSession: s.longestSession ? { ...s.longestSession, title: null, project: name(s.longestSession.project) } : null,
    topFile: s.topFile ? { name: 'a secret file', count: s.topFile.count } : null,
    topWords: [],
    commitMessage: s.projects[0] ? s.commitMessage.split(s.projects[0].name).join(name(s.projects[0].name)) : s.commitMessage,
  }
}
