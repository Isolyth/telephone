import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { badTranslate, sanitizeChain, defaultHopsFor, LANGS } from './src/translate.js'
import { buildMessages } from './src/history.js'
import { buildSanityMessages } from './src/sanity.js'
import { ArgosWorker } from './src/argos.js'

const ROOT = fileURLToPath(new URL('.', import.meta.url))

// Minimal .env loader: KEY=VALUE lines, # comments, no interpolation.
async function loadEnv() {
  try {
    const raw = await readFile(join(ROOT, '.env'), 'utf8')
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
      if (m && !line.trim().startsWith('#')) process.env[m[1]] ??= m[2]
    }
  } catch {
    // No .env file — rely on the ambient environment.
  }
}
await loadEnv()

const API_KEY = process.env.OPENROUTER_API_KEY
const MODEL = process.env.OPENROUTER_MODEL || 'openai/gpt-5.6-luna'
const PORT = Number(process.env.PORT || 3000)
if (!API_KEY) {
  console.error('OPENROUTER_API_KEY is not set. Put it in .env.')
  process.exit(1)
}

// Translation backend: 'argos' is the local python worker (unlimited, offline),
// 'mymemory' the free public API. 'auto' prefers argos and falls back whenever
// the worker is unusable, re-probing on every /api/langs call.
const TRANSLATOR = process.env.TRANSLATOR || 'auto'
const argos =
  TRANSLATOR === 'mymemory'
    ? null
    : new ArgosWorker({
        python: process.env.ARGOS_PYTHON || join(ROOT, '.venv/bin/python'),
        script: join(ROOT, 'scripts/argos_worker.py'),
        ldLibraryPath: process.env.ARGOS_LD_LIBRARY_PATH,
      })

// Current backend state; refreshed at startup and on /api/langs.
const translator = { backend: 'mymemory', available: Object.keys(LANGS) }

async function refreshTranslator() {
  if (argos) {
    try {
      const available = await argos.langs()
      if (available.length >= 3) {
        Object.assign(translator, { backend: 'argos', available })
        return translator
      }
      throw new Error(`only ${available.length} languages installed`)
    } catch (err) {
      if (TRANSLATOR === 'argos') throw err
      console.error(`argos unavailable (${err.message}), using mymemory`)
    }
  }
  Object.assign(translator, { backend: 'mymemory', available: Object.keys(LANGS) })
  return translator
}

async function completion(messages) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, messages }),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`OpenRouter HTTP ${res.status}: ${detail.slice(0, 300)}`)
  }
  const body = await res.json()
  const content = body.choices?.[0]?.message?.content
  if (typeof content !== 'string') throw new Error('OpenRouter returned no message content')
  return content
}

async function handleChat(req, res) {
  let raw = ''
  for await (const part of req) raw += part
  const { turns, replaceHistory, hops, sanity } = JSON.parse(raw)
  const messages = buildMessages(turns, Boolean(replaceHistory))
  const chain = sanitizeChain(hops, translator.available)

  const original = await completion(messages)

  // A translator outage degrades gracefully: the reply arrives unmangled.
  let mangled = null
  let steps = null
  let translateError = null
  try {
    const out = await badTranslate(original, {
      email: process.env.MYMEMORY_EMAIL,
      chain,
      translateFn: translator.backend === 'argos' ? (t, from, to) => argos.translate(t, from, to) : undefined,
    })
    mangled = out.text
    steps = out.steps
  } catch (err) {
    translateError = String(err.message || err)
  }

  // The sanity pass: a history-free request that repairs the wreckage a little.
  // Its failure also degrades gracefully — the raw mangled text stands.
  let sanitized = null
  let sanityError = null
  const sanityMessages = mangled != null ? buildSanityMessages(sanity, mangled) : null
  if (sanityMessages) {
    try {
      sanitized = await completion(sanityMessages)
    } catch (err) {
      sanityError = String(err.message || err)
    }
  }

  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ original, mangled, steps, translateError, sanitized, sanityMode: sanitized ? sanity : null, sanityError }))
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
}

async function serveStatic(pathname, res) {
  const file = pathname === '/' ? 'index.html' : pathname.slice(1)
  if (file.includes('..')) {
    res.writeHead(400).end()
    return
  }
  try {
    const data = await readFile(join(ROOT, 'public', file))
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' })
    res.end(data)
  } catch {
    res.writeHead(404).end('not found')
  }
}

http
  .createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost')
    try {
      if (req.method === 'POST' && pathname === '/api/chat') await handleChat(req, res)
      else if (req.method === 'GET' && pathname === '/api/langs') {
        const { backend, available } = await refreshTranslator()
        const langs = Object.fromEntries(available.map(code => [code, LANGS[code]]))
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ langs, defaultHops: defaultHopsFor(available), backend }))
      } else await serveStatic(pathname, res)
    } catch (err) {
      console.error(err)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: String(err.message || err) }))
    }
  })
  .listen(PORT, async () => {
    await refreshTranslator().catch(err => {
      console.error(`TRANSLATOR=argos but the worker is unusable: ${err.message}`)
      process.exit(1)
    })
    console.log(`telephone listening on http://localhost:${PORT} (translator: ${translator.backend})`)
  })

process.on('exit', () => argos?.stop())
process.on('SIGINT', () => process.exit(0))
process.on('SIGTERM', () => process.exit(0))
