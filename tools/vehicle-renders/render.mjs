#!/usr/bin/env node
// Renders the Vehicle page's shots from presets.json into tools/vehicle-renders/.raw (full-size PNGs, plus the
// thruster positions of the top view). finish.py turns them into the page's assets. See README.md.
//
//   node tools/vehicle-renders/render.mjs [--only hero,exploded,top]
//
// Needs Google Chrome (CHROME_PATH to override the macOS default) and the project's own node_modules (three,
// puppeteer-core). Offline: nothing is fetched and no credentials are used.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const RAW = path.join(HERE, '.raw')
const require = createRequire(path.join(ROOT, 'package.json'))
const puppeteer = require('puppeteer-core')
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const presets = JSON.parse(fs.readFileSync(path.join(HERE, 'presets.json'), 'utf8'))
const onlyArg = process.argv.indexOf('--only')
const wanted = onlyArg > 0 ? process.argv[onlyArg + 1].split(',') : null

// the render page, three.js and the model, from the repository (nothing else is served)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' }
const MODEL = path.join(ROOT, presets.model)
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const file = u === '/' ? path.join(HERE, 'render.html')
    : u.startsWith('/three/') ? path.join(ROOT, 'node_modules', u)
    : u === '/models/wailord-web-clean.glb' ? MODEL : null
  if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const origin = `http://127.0.0.1:${server.address().port}`

// each shot, and for the exploded view one mask render per overlay
const jobs = []
for (const shot of presets.shots) {
  if (wanted && !wanted.includes(shot.name)) continue
  jobs.push({ ...shot, out: shot.name })
  for (const part of shot.overlays ?? []) jobs.push({ ...shot, out: `${shot.name}-${part}`, only: [part] })
}

fs.mkdirSync(RAW, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 600000,
  args: ['--use-mock-keychain', '--password-store=basic', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  for (const job of jobs) {
    const [w, h] = job.size
    const page = await browser.newPage()
    await page.setViewport({ width: w, height: h })
    page.on('pageerror', (e) => console.error('page error:', e.message))
    await page.goto(`${origin}/?w=${w}&h=${h}`)
    await page.waitForFunction('window.ready', { timeout: 120000 })
    const result = await page.evaluate((job, p) => {
      if (job.explode) window.explode(job.explode)
      window.smoothNormals(p.smoothNormals.angle, p.smoothNormals.passes)
      if (job.pale) window.paleStudio(job.pale)
      if (job.dark) window.darkStudio(job.dark)
      window.treatment(p.treatment)
      if (job.only) window.only(job.only)
      const png = window.shoot(job.camera)
      return { png, thrusters: job.thrusters ? window.thrusters() : null }
    }, job, presets)
    fs.writeFileSync(path.join(RAW, `${job.out}.png`), Buffer.from(result.png.split(',')[1], 'base64'))
    if (result.thrusters) fs.writeFileSync(path.join(RAW, `${job.out}.thrusters.json`), JSON.stringify(result.thrusters, null, 1))
    console.log(`rendered ${job.out} (${w}×${h})`)
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
