// Only serve the static playground assets and the ESM files they import.
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'

const assets = new Map()
const mime = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8'
}
for (const dir of ['examples/playground', 'dist']) {
  const path = new URL('../' + dir + '/', import.meta.url)
  for (const name of readdirSync(path)) {
    const type = mime[name.split('.').pop()]
    if (type) assets.set('/' + dir + '/' + name, { type, body: readFileSync(new URL(name, path)) })
  }
}
// Allow only the public fixtures needed by the playgrounds.
for (const file of ['treasury-2025.csv', 'penguins.csv', 'shuttle.csv', 'mujoco.csv']) {
  const path = '/examples/data/' + file
  assets.set(path, {
    type: 'text/csv; charset=utf-8',
    body: readFileSync(new URL('..' + path, import.meta.url))
  })
}
const port = Number(process.env.PORT || 8080)
createServer((req, res) => {
  const path = req.url.split('?')[0]
  if (path === '/' || path === '/examples/playground/') {
    res.writeHead(302, { Location: '/examples/playground/index.html' }).end()
    return
  }
  const asset = assets.get(path)
  if (!asset) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-store' })
  res.end(asset.body)
}).listen(port, '127.0.0.1', () => console.log('Open http://127.0.0.1:' + port))
