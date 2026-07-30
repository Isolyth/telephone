import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chunk, badTranslate, CHAIN } from '../src/translate.js'

test('chunk keeps short text whole', () => {
  assert.deepEqual(chunk('hello world'), ['hello world'])
})

test('chunk splits long text on sentence boundaries under the limit', () => {
  const sentence = 'This is a sentence that pads things out quite a bit, yes it does. '
  const text = sentence.repeat(12).trim() // ~790 chars
  const parts = chunk(text, 500)
  assert.ok(parts.length >= 2)
  for (const p of parts) {
    assert.ok(p.length <= 500, `chunk too long: ${p.length}`)
    assert.ok(p.trim().length > 0)
  }
  // No text is lost — rejoining recovers every word in order.
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' '))
})

test('chunk hard-splits a single monster sentence', () => {
  const text = 'a'.repeat(1200)
  const parts = chunk(text, 500)
  assert.ok(parts.every(p => p.length <= 500))
  assert.equal(parts.join(''), text)
})

test('CHAIN starts and ends in english and passes through 3 other languages', () => {
  assert.equal(CHAIN[0], 'en')
  assert.equal(CHAIN[CHAIN.length - 1], 'en')
  assert.equal(new Set(CHAIN).size, CHAIN.length - 1) // only 'en' repeats
  assert.ok(CHAIN.length >= 5)
})

test('badTranslate walks the full chain and returns every hop', async () => {
  const calls = []
  const fakeFetch = async url => {
    const u = new URL(url)
    calls.push({ q: u.searchParams.get('q'), langpair: u.searchParams.get('langpair') })
    return {
      ok: true,
      json: async () => ({
        responseStatus: 200,
        responseData: { translatedText: `[${u.searchParams.get('langpair')}]` },
      }),
    }
  }
  const out = await badTranslate('hello', { fetchImpl: fakeFetch })
  // One call per hop (short text = one chunk each).
  const expectedPairs = []
  for (let i = 0; i < CHAIN.length - 1; i++) expectedPairs.push(`${CHAIN[i]}|${CHAIN[i + 1]}`)
  assert.deepEqual(calls.map(c => c.langpair), expectedPairs)
  // Each hop feeds the next.
  assert.equal(calls[1].q, `[${expectedPairs[0]}]`)
  // Result is the final hop's text, and steps expose every intermediate.
  assert.equal(out.text, `[${expectedPairs[expectedPairs.length - 1]}]`)
  assert.equal(out.steps.length, CHAIN.length)
  assert.equal(out.steps[0].text, 'hello')
  assert.equal(out.steps[0].lang, 'en')
})

test('badTranslate translates each chunk of a long text separately', async () => {
  const fakeFetch = async url => {
    const u = new URL(url)
    return {
      ok: true,
      json: async () => ({
        responseStatus: 200,
        responseData: { translatedText: u.searchParams.get('q') },
      }),
    }
  }
  const sentence = 'Padding sentence for the chunker to lean on, quite long indeed. '
  const text = sentence.repeat(20).trim() // well over 500 chars
  const out = await badTranslate(text, { fetchImpl: fakeFetch })
  assert.equal(out.text.replace(/\s+/g, ' '), text.replace(/\s+/g, ' '))
})

test('badTranslate throws a useful error when the API rejects', async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({ responseStatus: 429, responseDetails: 'QUOTA EXCEEDED' }),
  })
  await assert.rejects(() => badTranslate('hello', { fetchImpl: fakeFetch }), /QUOTA EXCEEDED/)
})
