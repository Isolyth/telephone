import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildMessages } from '../src/history.js'

const turns = [
  { role: 'user', content: 'hi' },
  { role: 'assistant', original: 'Hello! How can I help?', mangled: 'Greetings! What is the help?' },
  { role: 'user', content: 'tell me a joke' },
]

test('buildMessages uses original assistant text when replaceHistory is off', () => {
  const messages = buildMessages(turns, false)
  assert.deepEqual(messages, [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'Hello! How can I help?' },
    { role: 'user', content: 'tell me a joke' },
  ])
})

test('buildMessages uses mangled assistant text when replaceHistory is on', () => {
  const messages = buildMessages(turns, true)
  assert.equal(messages[1].content, 'Greetings! What is the help?')
})

test('buildMessages falls back to original when a turn has no mangled text', () => {
  const messages = buildMessages(
    [{ role: 'assistant', original: 'plain', mangled: null }],
    true,
  )
  assert.equal(messages[0].content, 'plain')
})

test('buildMessages prefers the sanitized text over the mangled when replacing', () => {
  const messages = buildMessages(
    [{ role: 'assistant', original: 'orig', mangled: 'garbled', sanitized: 'cleaned garble' }],
    true,
  )
  assert.equal(messages[0].content, 'cleaned garble')
})

test('buildMessages ignores sanitized text when replaceHistory is off', () => {
  const messages = buildMessages(
    [{ role: 'assistant', original: 'orig', mangled: 'garbled', sanitized: 'cleaned garble' }],
    false,
  )
  assert.equal(messages[0].content, 'orig')
})

test('buildMessages passes user turns through untouched', () => {
  const messages = buildMessages([{ role: 'user', content: 'yo' }], true)
  assert.deepEqual(messages, [{ role: 'user', content: 'yo' }])
})
