import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSanityMessages, SANITY_MODES } from '../src/sanity.js'

test('sanity mode builds a history-free correction request', () => {
  const messages = buildSanityMessages('sanity', 'teh mangled txt')
  assert.equal(messages.length, 2)
  assert.equal(messages[0].role, 'system')
  assert.match(messages[0].content, /formatting/i)
  assert.match(messages[0].content, /grammar/i)
  assert.doesNotMatch(messages[0].content, /factual/i)
  assert.deepEqual(messages[1], { role: 'user', content: 'teh mangled txt' })
})

test('supersanity mode also asks for factual correction', () => {
  const messages = buildSanityMessages('supersanity', 'the moon is cheese')
  assert.match(messages[0].content, /factual/i)
  assert.match(messages[0].content, /grammar/i)
})

test('both modes forbid changing tone or phrasing', () => {
  for (const mode of SANITY_MODES) {
    assert.match(buildSanityMessages(mode, 'x')[0].content, /tone/i)
  }
})

test('both modes demand minimal edits that keep the original word choices', () => {
  for (const mode of SANITY_MODES) {
    const prompt = buildSanityMessages(mode, 'x')[0].content
    assert.match(prompt, /word choice/i)
    assert.match(prompt, /as few words as possible/i)
    // The prompt anchors the rule with a concrete keep-it example.
    assert.match(prompt, /help codes/)
    assert.match(prompt, /under-edit/i)
  }
})

test('unknown or absent mode builds nothing', () => {
  assert.equal(buildSanityMessages('off', 'x'), null)
  assert.equal(buildSanityMessages(undefined, 'x'), null)
  assert.equal(buildSanityMessages('drop table', 'x'), null)
})
