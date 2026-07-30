import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderMarkdown } from '../public/markdown.js'

test('escapes raw HTML', () => {
  assert.equal(
    renderMarkdown('<script>alert(1)</script>'),
    '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
  )
})

test('renders bold and italic', () => {
  assert.equal(renderMarkdown('**bold** and *italic*'), '<p><strong>bold</strong> and <em>italic</em></p>')
})

test('leaves the mangled-translator "* *" litter alone', () => {
  // Space-separated asterisks are not emphasis delimiters.
  assert.equal(renderMarkdown('- * * Pancakes are dessert.* *'), '<ul><li>* * Pancakes are dessert.* *</li></ul>')
})

test('renders inline code without formatting its contents', () => {
  assert.equal(renderMarkdown('use `**not bold**` here'), '<p>use <code>**not bold**</code> here</p>')
})

test('renders fenced code blocks verbatim and escaped', () => {
  const out = renderMarkdown('```js\nconst a = 1 < 2\n**nope**\n```')
  assert.equal(out, '<pre><code>const a = 1 &lt; 2\n**nope**</code></pre>')
})

test('renders headings', () => {
  assert.equal(renderMarkdown('## Hot takes'), '<h2>Hot takes</h2>')
})

test('renders unordered lists from consecutive items', () => {
  assert.equal(renderMarkdown('- one\n- two'), '<ul><li>one</li><li>two</li></ul>')
})

test('renders ordered lists', () => {
  assert.equal(renderMarkdown('1. one\n2. two'), '<ol><li>one</li><li>two</li></ol>')
})

test('renders safe links and drops unsafe schemes', () => {
  assert.equal(
    renderMarkdown('[hi](https://example.com)'),
    '<p><a href="https://example.com" target="_blank" rel="noopener">hi</a></p>',
  )
  // javascript: URLs render as plain text, not links.
  const out = renderMarkdown('[hi](javascript:alert(1))')
  assert.ok(!out.includes('<a '), out)
})

test('separates paragraphs on blank lines, breaks on single newlines', () => {
  assert.equal(renderMarkdown('line one\nline two\n\nnext para'), '<p>line one<br>line two</p><p>next para</p>')
})

test('renders blockquotes', () => {
  assert.equal(renderMarkdown('> wisdom'), '<blockquote><p>wisdom</p></blockquote>')
})

test('plain text round-trips as a single paragraph', () => {
  assert.equal(renderMarkdown('just words'), '<p>just words</p>')
})
