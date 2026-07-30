import { renderMarkdown } from './markdown.js'

// Client state: the full turn list. Assistant turns keep both texts so the
// history toggle can be flipped at any time — it applies retroactively to the
// whole conversation on the next send.
const turns = []

// The middle hops of the translation chain (English endpoints are implied).
// Persisted so a reload keeps your favourite tour route.
let hops = []
let langs = {}

const chat = document.getElementById('chat')
const composer = document.getElementById('composer')
const input = document.getElementById('input')
const send = document.getElementById('send')
const corrupt = document.getElementById('corrupt')
const sanity = document.getElementById('sanity')
const supersanity = document.getElementById('supersanity')
const tagline = document.getElementById('tagline')
const hopsButton = document.getElementById('hops-button')
const hopsPanel = document.getElementById('hops-panel')
const hopsChips = document.getElementById('hops-chips')
const langSelect = document.getElementById('lang-select')

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function langName(code) {
  return langs[code] ?? code
}

function saveHops() {
  localStorage.setItem('telephone.hops', JSON.stringify(hops))
}

let backend = 'mymemory'

function renderHops() {
  const via = backend === 'argos' ? 'translated locally' : 'via mymemory'
  tagline.textContent = `every reply survives en → ${hops.map(langName).join(' → ')} → en. barely. · ${via}`
  hopsChips.replaceChildren(
    ...hops.map((code, i) => {
      const chip = el('button', 'chip', `${langName(code)} ✕`)
      chip.type = 'button'
      chip.title = code
      chip.addEventListener('click', () => {
        hops.splice(i, 1)
        saveHops()
        renderHops()
      })
      return chip
    }),
  )
}

async function initLangs() {
  const res = await fetch('/api/langs')
  const body = await res.json()
  langs = body.langs
  backend = body.backend
  const stored = JSON.parse(localStorage.getItem('telephone.hops') ?? 'null')
  hops = Array.isArray(stored) && stored.every(c => langs[c])
    ? stored
    : body.defaultHops
  langSelect.replaceChildren(
    ...Object.entries(langs)
      .filter(([code]) => code !== 'en')
      .map(([code, name]) => {
        const option = el('option', null, `${name} (${code})`)
        option.value = code
        return option
      }),
  )
  renderHops()
}

// The sanity tiers are mutually exclusive — checking one unchecks the other.
sanity.addEventListener('change', () => { if (sanity.checked) supersanity.checked = false })
supersanity.addEventListener('change', () => { if (supersanity.checked) sanity.checked = false })

function sanityMode() {
  return supersanity.checked ? 'supersanity' : sanity.checked ? 'sanity' : 'off'
}

document.getElementById('reset-chat').addEventListener('click', () => {
  turns.length = 0
  chat.replaceChildren()
  input.focus()
})

hopsButton.addEventListener('click', () => {
  hopsPanel.hidden = !hopsPanel.hidden
  hopsButton.textContent = hopsPanel.hidden ? 'languages ▾' : 'languages ▴'
})

document.getElementById('add-hop').addEventListener('click', () => {
  hops.push(langSelect.value)
  saveHops()
  renderHops()
})

document.getElementById('reset-hops').addEventListener('click', () => {
  localStorage.removeItem('telephone.hops')
  initLangs()
})

function renderUser(content) {
  const bubble = el('div', 'msg user')
  bubble.innerHTML = renderMarkdown(content)
  chat.append(bubble)
}

function renderAssistant(turn) {
  const bubble = el('div', 'msg assistant')
  const body = el('div', 'md')
  body.innerHTML = renderMarkdown(turn.sanitized ?? turn.mangled ?? turn.original)
  bubble.append(body)
  if (turn.mangled != null) {
    const details = el('details')
    details.append(el('summary', null, 'what actually happened here'))
    const steps = [...(turn.steps ?? [])]
    if (turn.sanitized != null) steps.push({ lang: `${turn.sanityMode} pass ✨`, text: turn.sanitized })
    if (turn.sanityError) steps.push({ lang: 'sanity pass died', text: turn.sanityError })
    for (const step of steps) {
      const hop = el('div', 'hop')
      hop.append(el('b', null, langName(step.lang)), document.createTextNode(step.text))
      details.append(hop)
    }
    bubble.append(details)
  } else if (turn.translateError) {
    const note = el('details')
    note.append(el('summary', null, 'translator died — showing the original'))
    note.append(el('div', 'hop', turn.translateError))
    bubble.append(note)
  }
  chat.append(bubble)
}

function scroll() {
  chat.scrollTop = chat.scrollHeight
}

async function submit() {
  const content = input.value.trim()
  if (!content || send.disabled) return
  input.value = ''
  send.disabled = true

  turns.push({ role: 'user', content })
  renderUser(content)
  const pending = el('div', 'msg assistant pending', 'thinking, then losing it in translation…')
  chat.append(pending)
  scroll()

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turns, replaceHistory: corrupt.checked, hops, sanity: sanityMode() }),
    })
    const body = await res.json()
    if (!res.ok || body.error) throw new Error(body.error || `HTTP ${res.status}`)
    const turn = {
      role: 'assistant',
      original: body.original,
      mangled: body.mangled,
      steps: body.steps,
      translateError: body.translateError,
      sanitized: body.sanitized,
      sanityMode: body.sanityMode,
      sanityError: body.sanityError,
    }
    turns.push(turn)
    pending.remove()
    renderAssistant(turn)
  } catch (err) {
    pending.remove()
    turns.pop() // the failed user turn leaves the history too
    chat.append(el('div', 'msg assistant error', `✗ ${err.message}`))
  } finally {
    send.disabled = false
    scroll()
    input.focus()
  }
}

composer.addEventListener('submit', e => {
  e.preventDefault()
  submit()
})

input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    submit()
  }
})

initLangs()
