import { test } from 'node:test'
import assert from 'node:assert/strict'
import { badTranslate, sanitizeChain, CHAIN, LANGS } from '../src/translate.js'

test('LANGS names every default hop', () => {
  for (const code of CHAIN) assert.ok(LANGS[code], `missing ${code}`)
})

test('sanitizeChain wraps valid hops in english endpoints', () => {
  assert.deepEqual(sanitizeChain(['ja', 'fi', 'ar']), ['en', 'ja', 'fi', 'ar', 'en'])
})

test('sanitizeChain drops unknown codes and junk', () => {
  assert.deepEqual(sanitizeChain(['ja', 'klingon', 42, 'javascript:alert(1)']), ['en', 'ja', 'en'])
})

test('sanitizeChain collapses consecutive duplicate hops', () => {
  // en|en (and any x|x) requests are pointless — a repeated hop is dropped.
  assert.deepEqual(sanitizeChain(['ja', 'ja', 'fr']), ['en', 'ja', 'fr', 'en'])
  assert.deepEqual(sanitizeChain(['en', 'ja']), ['en', 'ja', 'en'])
})

test('sanitizeChain falls back to the default chain when nothing survives', () => {
  assert.deepEqual(sanitizeChain([]), CHAIN)
  assert.deepEqual(sanitizeChain(null), CHAIN)
  assert.deepEqual(sanitizeChain(['klingon']), CHAIN)
})

test('badTranslate walks a custom chain', async () => {
  const pairs = []
  const fakeFetch = async url => {
    const u = new URL(url)
    pairs.push(u.searchParams.get('langpair'))
    return {
      ok: true,
      json: async () => ({ responseStatus: 200, responseData: { translatedText: 'x' } }),
    }
  }
  const out = await badTranslate('hello', { fetchImpl: fakeFetch, chain: ['en', 'ja', 'en'] })
  assert.deepEqual(pairs, ['en|ja', 'ja|en'])
  assert.equal(out.steps.length, 3)
  assert.equal(out.steps[1].lang, 'ja')
})
