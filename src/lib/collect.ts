// Gather .jsonl transcript files from a folder picker or a drag-and-drop.
// Accepts ~/.claude, ~/.claude/projects, or any single project folder.

const pathOf = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name

const isCache = (p: string) => /(^|\/)stats-cache\.json$/.test(p)

// Chat files (.jsonl under projects/) plus stats-cache.json, which keeps full-year totals.
export function pickTranscripts(files: File[], paths?: string[]): File[] {
  const all = files.map((f, i) => ({ f, p: paths?.[i] ?? pathOf(f) }))
  const chats = all.filter((x) => x.p.endsWith('.jsonl'))
  const inProjects = chats.filter((x) => /(^|\/)projects\//.test(x.p))
  const caches = all.filter((x) => isCache(x.p))
  return [...(inProjects.length ? inProjects : chats), ...caches].map((x) => x.f)
}

export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[]
  const files: File[] = []
  const paths: string[] = []
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      if (!entry.name.endsWith('.jsonl') && entry.name !== 'stats-cache.json') return
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))
      files.push(file)
      paths.push(prefix + entry.name)
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej))
        if (!batch.length) break
        for (const c of batch) await walk(c, prefix + entry.name + '/')
      }
    }
  }
  for (const e of entries) await walk(e, '')
  return pickTranscripts(files, paths)
}
