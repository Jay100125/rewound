// A tiny static server for the browser edition. Binds to 127.0.0.1 only, so
// nothing is reachable from other machines; stats.json is held in memory.
import { createServer, type Server } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json',
}

export function serve(root: string, stats: unknown, port: number): Promise<{ server: Server; url: string }> {
  const json = JSON.stringify(stats)
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname)
    if (path === '/stats.json') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      return res.end(json)
    }
    let file = normalize(join(root, path))
    if (!file.startsWith(root + sep) && file !== root) {
      res.writeHead(403)
      return res.end()
    }
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html')
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    res.end(readFileSync(file))
  })
  return new Promise((resolve, reject) => {
    const tryPort = (p: number) => {
      server.once('error', (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' && p !== 0 ? tryPort(0) : reject(e)))
      server.listen(p, '127.0.0.1', () => {
        const a = server.address()
        resolve({ server, url: `http://127.0.0.1:${typeof a === 'object' && a ? a.port : p}/` })
      })
    }
    tryPort(port)
  })
}
