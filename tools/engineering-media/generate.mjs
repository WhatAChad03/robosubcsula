#!/usr/bin/env node
// The Engineering page's one generated asset: the underwater background loop behind its pinned opening. Illustrative
// only (no vehicle, no hardware): the site's own deep-water still (public/media/vehicle/deep-water-illustrative.webp)
// brought to gentle motion with Higgsfield image-to-video. Every non-secret setting is in generation.json, and the
// result is recorded there too; loop.sh turns the download into the page's web-ready files.
//
//   node tools/engineering-media/generate.mjs
//
// Reads HIGGSFIELD_API_KEY ("KEY_ID:KEY_SECRET") from the project's .env, sends it only to api.higgsfield.ai, and
// never prints or writes it. Local tooling only: nothing here is part of the site's bundle.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const RAW = path.join(HERE, '.raw')
const SPEC = path.join(HERE, 'generation.json')
const spec = JSON.parse(fs.readFileSync(SPEC, 'utf8'))
const API = 'https://api.higgsfield.ai'

const env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8')
const key = env.split('\n').find((l) => l.startsWith('HIGGSFIELD_API_KEY='))?.slice('HIGGSFIELD_API_KEY='.length).trim().replace(/^["']|["']$/g, '')
if (!key) throw new Error('HIGGSFIELD_API_KEY is not set in .env')
const auth = { Authorization: `Key ${key}` }

async function call(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { ...auth, 'Content-Type': 'application/json', ...(init.headers ?? {}) } })
  const text = await res.text()
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${new URL(url).pathname}: ${res.status} ${text.slice(0, 300)}`)
  return JSON.parse(text)
}

fs.mkdirSync(RAW, { recursive: true })
// the input still, as a JPEG within the model's 1,440px limit
const input = path.join(RAW, 'input.jpg')
execFileSync('python3', ['-c', `from PIL import Image
im = Image.open(${JSON.stringify(path.join(ROOT, spec.input))}).convert('RGB')
im.thumbnail((1440, 1440)); im.save(${JSON.stringify(input)}, quality=92)`])

// 1. upload it (the presigned URL gets no credentials)
const up = await call(`${API}/files/generate-upload-url`, { method: 'POST', body: JSON.stringify({ content_type: 'image/jpeg' }) })
const put = await fetch(up.upload_url, { method: 'PUT', headers: up.upload_headers, body: fs.readFileSync(input) })
if (!put.ok) throw new Error(`upload: ${put.status}`)

// 2. submit, then poll
const job = await call(`${API}/${spec.model}`, {
  method: 'POST',
  headers: { 'Idempotency-Key': `robosubla-eng-${spec.seed}-${Date.now()}` },
  body: JSON.stringify({ ...spec.arguments, seed: spec.seed, image_url: up.public_url }),
})
console.log('submitted', job.request_id)
let status
for (let wait = 4000; ; wait = Math.min(wait * 1.5, 20000)) {
  await new Promise((r) => setTimeout(r, wait))
  status = await call(job.status_url)
  console.log('status', status.status)
  if (status.status === 'completed') break
  if (['failed', 'nsfw', 'canceled', 'cancelled'].includes(status.status)) throw new Error(`generation ${status.status}`)
}

// 3. download, and record what was made
const url = status.video?.url ?? status.videos?.[0]?.url
if (!url) throw new Error('no video in the completed response')
const out = path.join(RAW, 'generated.mp4')
fs.writeFileSync(out, Buffer.from(await (await fetch(url)).arrayBuffer()))
spec.result = { request_id: job.request_id, completed: new Date().toISOString(), file: 'tools/engineering-media/.raw/generated.mp4' }
fs.writeFileSync(SPEC, `${JSON.stringify(spec, null, 2)}\n`)
console.log('saved', path.relative(ROOT, out))
