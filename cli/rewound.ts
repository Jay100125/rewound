// npx rewound-cli: reads ~/.claude (chats + stats-cache.json) on this machine, then opens the story in the
// browser from a server on this computer only (127.0.0.1). Nothing is uploaded and there is no website.
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { Aggregator } from '../src/parser/aggregate'
import { compact } from '../src/shared/format'
import { serve } from './serve'

const tint = (code: string) => (t: string) => (process.stdout.isTTY && !process.env.NO_COLOR ? `\x1b[${code}m${t}\x1b[0m` : t)
const c = { green: tint('32'), dim: tint('2'), bold: tint('1') }

// the browser edition is shipped inside the package, next to this file
const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '../dist')

const args = process.argv.slice(2)
const flag = (f: string) => args.includes(f)
const opt = (f: string) => {
  const i = args.indexOf(f)
  return i >= 0 ? args[i + 1] : undefined
}

if (flag('-h') || flag('--help')) {
  console.log(`rewound: your year with Claude Code (unofficial)

  npx rewound-cli          read your Claude Code history, then open your story in the browser

  -y, --yes       don't ask, just open it
  --look <l>      browser look: term (default) or paper
  --year <yyyy>   which year (default: this year)
  --dir <path>    a .claude folder to read; repeat for more (default: yours,
                  plus every /home/*/.claude when run as root)
  --json <file>   save the summary as JSON and exit (no browser)
  --no-open       don't open a browser; print the local address instead
  --port <n>      port for the browser version (default 7337)`)
  process.exit(0)
}

// Which .claude folders to read. Accepts a .claude folder or its projects/ folder.
function claudeDirs(): string[] {
  const given = args.flatMap((a, i) => (a === '--dir' && args[i + 1] ? [args[i + 1]] : []))
  const dirs = given.length ? given : [process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')]
  if (!given.length && process.env.SUDO_USER) dirs.push(join(process.platform === 'darwin' ? '/Users' : '/home', process.env.SUDO_USER, '.claude'))
  if (!given.length && process.getuid?.() === 0) {
    for (const base of ['/home', '/Users']) {
      if (!existsSync(base)) continue
      for (const u of readdirSync(base)) {
        const d = join(base, u, '.claude')
        if (existsSync(join(d, 'projects'))) dirs.push(d)
      }
    }
  }
  const norm = dirs.map((d) => resolve(d.replace(/^~(?=\/|$)/, homedir())).replace(/\/projects\/?$/, ''))
  return [...new Set(norm)].filter((d) => existsSync(d))
}

function* walk(dir: string): Generator<string> {
  if (!existsSync(dir)) return
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* walk(p)
    else if (e.name.endsWith('.jsonl')) yield p
  }
}

const dirs = claudeDirs()
if (!dirs.length) {
  console.error('Could not find a .claude folder. Have you used Claude Code on this machine? Try --dir <path>.')
  process.exit(1)
}

const year = Number(opt('--year')) || new Date().getFullYear()
const agg = new Aggregator(year)
const files = dirs.flatMap((d) => [...walk(join(d, 'projects'))])
for (const d of dirs) {
  const c = join(d, 'stats-cache.json')
  if (existsSync(c)) agg.addStatsCache(readFileSync(c, 'utf8'))
}
const total = files.reduce((n, f) => n + statSync(f).size, 0) || 1
let done = 0
const t0 = Date.now()
console.log(`  reading ${dirs.join(', ')}`)

for (const f of files) {
  const rl = createInterface({ input: createReadStream(f, { encoding: 'utf8' }), crlfDelay: Infinity })
  for await (const line of rl) agg.addLine(line)
  done += statSync(f).size
  if (process.stderr.isTTY) process.stderr.write(`\r  reading your year... ${Math.round((done / total) * 100)}%   `)
}
if (process.stderr.isTTY) process.stderr.write('\r' + ' '.repeat(40) + '\r')

const raw = agg.finish()
if (!raw.prompts) {
  console.error(`  No Claude Code prompts from ${year} found in ${dirs.join(', ')}.`)
  process.exit(1)
}
const tk = compact(raw.tokens.total)
console.log(`  ${c.green('✓')} ${raw.sessions.toLocaleString('en-US')} sessions · ${tk.num}${tk.unit ? ' ' + tk.unit : ''} tokens · read in ${((Date.now() - t0) / 1000).toFixed(1)}s, all on this computer`)

const jsonOut = opt('--json')
if (jsonOut) {
  writeFileSync(jsonOut, JSON.stringify(raw, null, 2))
  console.log(`  saved ${jsonOut}`)
  process.exit(0)
}

const ask = (q: string) =>
  new Promise<string>((r) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    rl.question(q, (a) => {
      rl.close()
      r(a.trim().toLowerCase())
    })
  })

if (process.stdin.isTTY && !flag('-y') && !flag('--yes') && !flag('--web')) {
  const a = await ask(`  ${c.green('?')} Your ${year} Rewound is ready. Open it in your browser? ${c.bold('[Y/n]')} `)
  if (a && !a.startsWith('y')) {
    console.log(c.dim('  ok, maybe later. run npx rewound-cli again any time.'))
    process.exit(0)
  }
}
if (!existsSync(join(WEB, 'index.html'))) {
  console.error('  The browser files are missing from this install. Try: npx rewound-cli@latest')
  process.exit(1)
}

const look = opt('--look') === 'paper' ? 'paper' : 'term'
const { server, url } = await serve(WEB, raw, Number(opt('--port')) || 7337)
const page = `${url}?look=${look}`
console.log(`\n  ${c.green('→')} ${c.bold(page)}`)
console.log(c.dim(`    served from this computer only · nothing is uploaded · Ctrl+C to stop\n`))
if (!flag('--no-open')) {
  let cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  let a = process.platform === 'win32' ? ['/c', 'start', '', page] : [page]
  // under sudo, open the browser as the real user, not as root
  if (process.env.SUDO_USER && process.platform !== 'win32') {
    a = ['-u', process.env.SUDO_USER, cmd, ...a]
    cmd = 'sudo'
  }
  spawn(cmd, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}
process.on('SIGINT', () => {
  server.close()
  console.log(c.dim('\n  bye. see you next year.'))
  process.exit(0)
})
