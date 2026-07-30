// A small, XSS-safe markdown renderer covering what chat replies actually use:
// paragraphs, headings, lists, blockquotes, fenced + inline code, bold, italic,
// links. All input is HTML-escaped before any markup is applied, and link hrefs
// are restricted to safe schemes. Shared between the browser and the test suite.

function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const SAFE_HREF = /^(https?:|mailto:|#|\/)/i

function inline(text) {
  let out = escapeHtml(text)

  // Code spans are lifted out first so nothing formats their contents.
  const stash = []
  out = out.replace(/`([^`]+)`/g, (_, code) => {
    stash.push(`<code>${code}</code>`)
    return `\x00${stash.length - 1}\x00`
  })

  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, href) =>
    SAFE_HREF.test(href)
      ? `<a href="${href}" target="_blank" rel="noopener">${label}</a>`
      : match,
  )
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  // Emphasis delimiters hug their content — stray "* *" translator litter stays literal.
  out = out.replace(/\*([^*\s](?:[^*]*[^*\s])?)\*/g, '<em>$1</em>')

  return out.replace(/\x00(\d+)\x00/g, (_, i) => stash[i])
}

export function renderMarkdown(text) {
  const lines = text.split('\n')
  const out = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (/^\s*$/.test(line)) {
      i++
      continue
    }

    if (/^```/.test(line)) {
      const code = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++])
      i++ // closing fence
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`)
      i++
      continue
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${inline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`)
        i++
      }
      out.push(`<ul>${items.join('')}</ul>`)
      continue
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(`<li>${inline(lines[i].replace(/^\s*\d+[.)]\s+/, ''))}</li>`)
        i++
      }
      out.push(`<ol>${items.join('')}</ol>`)
      continue
    }

    if (/^\s*&gt;|^\s*>/.test(line)) {
      const quoted = []
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoted.push(lines[i].replace(/^\s*>\s?/, ''))
        i++
      }
      out.push(`<blockquote>${renderMarkdown(quoted.join('\n'))}</blockquote>`)
      continue
    }

    // Paragraph: consecutive non-blank, non-block lines; single newlines become <br>.
    const para = []
    while (
      i < lines.length &&
      !/^\s*$/.test(lines[i]) &&
      !/^```|^#{1,6}\s|^\s*[-*+]\s+|^\s*\d+[.)]\s+|^\s*>/.test(lines[i])
    ) {
      para.push(inline(lines[i]))
      i++
    }
    out.push(`<p>${para.join('<br>')}</p>`)
  }

  return out.join('')
}
