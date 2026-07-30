import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { badTranslate, toArgosCode, fromArgosCode, sanitizeChain, defaultHopsFor, LANGS } from '../src/translate.js'
import { ArgosWorker } from '../src/argos.js'

test('code mapping bridges our roster and argos codes', () => {
  assert.equal(toArgosCode('zh-CN'), 'zh')
  assert.equal(fromArgosCode('zh'), 'zh-CN')
  assert.equal(toArgosCode('no'), 'nb')
  assert.equal(fromArgosCode('nb'), 'no')
  assert.equal(toArgosCode('fr'), 'fr')
  assert.equal(fromArgosCode('fr'), 'fr')
})

test('badTranslate routes chunks through a custom translateFn', async () => {
  const calls = []
  const translateFn = async (text, from, to) => {
    calls.push({ text, from, to })
    return `<${from}→${to}>`
  }
  const out = await badTranslate('hello', { translateFn, chain: ['en', 'zh-CN', 'en'] })
  assert.deepEqual(calls, [
    { text: 'hello', from: 'en', to: 'zh-CN' },
    { text: '<en→zh-CN>', from: 'zh-CN', to: 'en' },
  ])
  assert.equal(out.text, '<zh-CN→en>')
  assert.equal(out.steps.length, 3)
})

test('sanitizeChain restricted to an available set drops unavailable hops', () => {
  const available = ['en', 'zh-CN', 'fr', 'ja']
  assert.deepEqual(sanitizeChain(['zh-CN', 'sw', 'ja'], available), ['en', 'zh-CN', 'ja', 'en'])
})

test('defaultHopsFor picks three preferred hops from what is available', () => {
  // Full roster keeps the classic chain.
  assert.deepEqual(defaultHopsFor(Object.keys(LANGS)), ['zh-CN', 'fr', 'sw'])
  // An argos-ish set without swahili substitutes the next preference.
  const hops = defaultHopsFor(['en', 'zh-CN', 'fr', 'ja', 'de'])
  assert.equal(hops.length, 3)
  assert.deepEqual(hops.slice(0, 2), ['zh-CN', 'fr'])
  assert.ok(!hops.includes('sw'))
})

test('sanitizeChain with an available set falls back to its default hops', () => {
  const available = ['en', 'zh-CN', 'fr', 'ja']
  assert.deepEqual(sanitizeChain(['sw'], available), ['en', ...defaultHopsFor(available), 'en'])
})

// A fake worker process: echoes back canned JSON-lines responses.
function fakeProcess(respond) {
  const proc = new EventEmitter()
  proc.stdin = new PassThrough()
  proc.stdout = new PassThrough()
  proc.stderr = new PassThrough()
  proc.kill = () => proc.emit('exit', 0)
  proc.stdin.on('data', chunk => {
    for (const line of chunk.toString().trim().split('\n')) {
      const request = JSON.parse(line)
      const response = respond(request)
      if (response) proc.stdout.write(JSON.stringify({ ...response, id: request.id }) + '\n')
    }
  })
  return proc
}

test('ArgosWorker speaks the JSON-lines protocol', async () => {
  const worker = new ArgosWorker({
    spawnImpl: () =>
      fakeProcess(req =>
        req.op === 'langs'
          ? { langs: ['en', 'zh', 'fr', 'nb'] }
          : { translatedText: `[${req.source}>${req.target}] ${req.q}` },
      ),
  })
  // langs are exposed in our roster codes.
  assert.deepEqual((await worker.langs()).sort(), ['en', 'fr', 'no', 'zh-CN'])
  // translate maps our codes to argos codes on the wire.
  assert.equal(await worker.translate('hi', 'zh-CN', 'en'), '[zh>en] hi')
  worker.stop()
})

test('ArgosWorker rejects pending requests when the worker errors', async () => {
  const worker = new ArgosWorker({
    spawnImpl: () => fakeProcess(req => ({ error: 'model exploded' })),
  })
  await assert.rejects(() => worker.translate('hi', 'en', 'fr'), /model exploded/)
  worker.stop()
})

test('ArgosWorker rejects everything in flight when the process dies', async () => {
  let proc
  const worker = new ArgosWorker({
    spawnImpl: () => {
      proc = fakeProcess(() => null) // never answers
      return proc
    },
  })
  const pending = worker.translate('hi', 'en', 'fr')
  proc.emit('exit', 1)
  await assert.rejects(() => pending, /exited/)
  worker.stop()
})
