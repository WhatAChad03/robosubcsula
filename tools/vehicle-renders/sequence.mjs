#!/usr/bin/env node
// Renders the Engineering page's opening sequence (presets.json "sequence") into tools/vehicle-renders/.raw/seq: the
// camera's moves between the held views, frame by frame, and at each lit hold a mask of the lit parts. sequence.py
// finishes them. Same scene, treatment and lighting as the Vehicle page's renders (render.html).
//
//   node tools/vehicle-renders/sequence.mjs
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const OUT = path.join(HERE, '.raw', 'seq')
const require = createRequire(path.join(ROOT, 'package.json'))
const puppeteer = require('puppeteer-core')
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const presets = JSON.parse(fs.readFileSync(path.join(HERE, 'presets.json'), 'utf8'))
const seq = presets.sequence

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' }
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const file = u === '/' ? path.join(HERE, 'render.html')
    : u.startsWith('/three/') ? path.join(ROOT, 'node_modules', u)
    : u === '/models/wailord-web-clean.glb' ? path.join(ROOT, presets.model) : null
  if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const origin = `http://127.0.0.1:${server.address().port}`

// the camera at each frame: eased from one held view to the next
const ease = (t) => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t
const cams = [seq.keys[0].camera]
for (let k = 1; k < seq.keys.length; k++) {
  const a = seq.keys[k - 1].camera, b = seq.keys[k].camera
  for (let f = 1; f <= seq.framesPerMove; f++) {
    const t = ease(f / seq.framesPerMove)
    cams.push({ az: mix(a.az, b.az, t), el: mix(a.el, b.el, t), dist: mix(a.dist, b.dist, t), fov: mix(a.fov, b.fov, t), target: a.target.map((v, i) => mix(v, b.target[i], t)) })
  }
}

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 600000,
  args: ['--use-mock-keychain', '--password-store=basic', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
const [w, h] = seq.size
async function scene(only) {
  const page = await browser.newPage()
  await page.setViewport({ width: w, height: h })
  await page.goto(`${origin}/?w=${w}&h=${h}`)
  await page.waitForFunction('window.ready', { timeout: 120000 })
  await page.evaluate((s, p, only) => {
    window.smoothNormals(p.smoothNormals.angle, p.smoothNormals.passes)
    window.darkStudio(s.dark)
    window.treatment(p.treatment)
    if (only) window.only(only)
  }, seq, presets, only)
  return page
}
const save = (name, png) => fs.writeFileSync(path.join(OUT, name), Buffer.from(png.split(',')[1], 'base64'))
try {
  const page = await scene(null)
  for (let i = 0; i < cams.length; i++) save(`f${String(i).padStart(3, '0')}.png`, await page.evaluate((c) => window.shoot(c), cams[i]))
  console.log(`rendered ${cams.length} frames (${w}×${h})`)
  await page.close()
  // each lit hold's mask (the scene changes for a mask, so each gets its own page)
  for (const [k, key] of seq.keys.entries()) {
    if (!key.lit) continue
    const p = await scene(key.lit)
    save(`mask-${key.name}.png`, await p.evaluate((c) => window.shoot(c), key.camera))
    fs.writeFileSync(path.join(OUT, `mask-${key.name}.json`), JSON.stringify({ frame: k * seq.framesPerMove }))
    console.log(`rendered mask ${key.name}`)
    await p.close()
  }
} finally {
  await browser.close()
  server.close()
}
