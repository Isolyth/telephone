// The bad translator: MyMemory's free machine-translation API, chained through
// several unrelated languages so meaning erodes at every hop. The API caps each
// request at 500 characters, so long texts get chunked and translated piecewise —
// which severs cross-sentence context and degrades the output even further. Good.

export const CHAIN = ['en', 'zh-CN', 'fr', 'sw', 'en']

// Languages the chain picker offers, keyed by MyMemory code. Native names,
// because half the fun is not being sure what you just added.
export const LANGS = {
  en: 'english',
  'zh-CN': '中文',
  fr: 'français',
  sw: 'kiswahili',
  ja: '日本語',
  ko: '한국어',
  ru: 'русский',
  ar: 'العربية',
  hi: 'हिन्दी',
  de: 'deutsch',
  es: 'español',
  it: 'italiano',
  pt: 'português',
  nl: 'nederlands',
  pl: 'polski',
  tr: 'türkçe',
  el: 'ελληνικά',
  he: 'עברית',
  th: 'ไทย',
  vi: 'tiếng việt',
  id: 'bahasa indonesia',
  fi: 'suomi',
  hu: 'magyar',
  cs: 'čeština',
  uk: 'українська',
  ro: 'română',
  sv: 'svenska',
  da: 'dansk',
  no: 'norsk',
  is: 'íslenska',
  et: 'eesti',
  lv: 'latviešu',
  lt: 'lietuvių',
  bg: 'български',
  sr: 'српски',
  hr: 'hrvatski',
  sk: 'slovenčina',
  sl: 'slovenščina',
  fa: 'فارسی',
  ur: 'اردو',
  bn: 'বাংলা',
  ta: 'தமிழ்',
  te: 'తెలుగు',
  ml: 'മലയാളം',
  kn: 'ಕನ್ನಡ',
  mr: 'मराठी',
  gu: 'ગુજરાતી',
  pa: 'ਪੰਜਾਬੀ',
  ne: 'नेपाली',
  si: 'සිංහල',
  my: 'မြန်မာ',
  km: 'ខ្មែរ',
  lo: 'ລາວ',
  ka: 'ქართული',
  hy: 'հայերեն',
  az: 'azərbaycan',
  kk: 'қазақ',
  uz: 'oʻzbek',
  mn: 'монгол',
  so: 'soomaali',
  am: 'አማርኛ',
  ha: 'hausa',
  yo: 'yorùbá',
  ig: 'igbo',
  zu: 'isizulu',
  xh: 'isixhosa',
  af: 'afrikaans',
  mg: 'malagasy',
  ms: 'bahasa melayu',
  tl: 'tagalog',
  mi: 'te reo māori',
  cy: 'cymraeg',
  ga: 'gaeilge',
  mt: 'malti',
  eu: 'euskara',
  ca: 'català',
  gl: 'galego',
  eo: 'esperanto',
  la: 'latina',
}

// The hops a fresh chain reaches for, in order of preference; availability
// varies by backend, so the default is whatever of these exists, topped up.
const PREFERRED_HOPS = ['zh-CN', 'fr', 'sw', 'ja', 'fi', 'hu', 'ar', 'ko']

// Picks three default hops from an available-code list.
export function defaultHopsFor(available) {
  const pool = new Set(available)
  const hops = PREFERRED_HOPS.filter(code => pool.has(code))
  for (const code of pool) {
    if (hops.length >= 3) break
    if (code !== 'en' && !hops.includes(code)) hops.push(code)
  }
  return hops.slice(0, 3)
}

// Turns a client-supplied hop list into a usable chain: codes outside the
// available set drop out, consecutive duplicates collapse (an x|x request is a
// no-op), and the result is anchored in English at both ends. An empty
// survivor list means the default chain for that availability.
export function sanitizeChain(hops, available = Object.keys(LANGS)) {
  const pool = new Set(available)
  const chain = ['en']
  for (const hop of Array.isArray(hops) ? hops : []) {
    if (typeof hop === 'string' && LANGS[hop] && pool.has(hop) && chain[chain.length - 1] !== hop) {
      chain.push(hop)
    }
  }
  if (chain[chain.length - 1] !== 'en') chain.push('en')
  return chain.length > 2 ? chain : ['en', ...defaultHopsFor(available), 'en']
}

const API = 'https://api.mymemory.translated.net/get'

// Splits text into pieces no longer than `max` characters, preferring sentence
// boundaries, falling back to hard splits for run-on monsters.
export function chunk(text, max = 500) {
  if (text.length <= max) return [text]
  const sentences = text.match(/[^.!?\n]+[.!?\n]*\s*/g) ?? [text]
  const parts = []
  let current = ''
  for (let sentence of sentences) {
    while (sentence.length > max) {
      if (current) {
        parts.push(current.trim())
        current = ''
      }
      parts.push(sentence.slice(0, max))
      sentence = sentence.slice(max)
    }
    if (current.length + sentence.length > max) {
      parts.push(current.trim())
      current = sentence
    } else {
      current += sentence
    }
  }
  if (current.trim()) parts.push(current.trim())
  return parts.filter(p => p.length > 0)
}

// Our roster uses MyMemory-style codes; Argos diverges on a few.
const ARGOS_CODE = { 'zh-CN': 'zh', no: 'nb' }
const ARGOS_CODE_BACK = Object.fromEntries(Object.entries(ARGOS_CODE).map(([a, b]) => [b, a]))

export function toArgosCode(code) {
  return ARGOS_CODE[code] ?? code
}

export function fromArgosCode(code) {
  return ARGOS_CODE_BACK[code] ?? code
}

// The default chunk-level translator: MyMemory's free public API.
async function mymemoryChunk(text, from, to, { fetchImpl, email }) {
  const url = new URL(API)
  url.searchParams.set('q', text)
  url.searchParams.set('langpair', `${from}|${to}`)
  if (email) url.searchParams.set('de', email) // raises the free daily quota
  const res = await fetchImpl(url.toString())
  if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`)
  const body = await res.json()
  if (body.responseStatus !== 200) {
    throw new Error(`MyMemory error: ${body.responseDetails || body.responseStatus}`)
  }
  return body.responseData.translatedText
}

async function translateStep(text, from, to, translate) {
  const pieces = []
  // The 500-char chunking applies to every backend — MyMemory requires it, and
  // it severs cross-sentence context, which keeps the output properly bad.
  for (const piece of chunk(text)) {
    pieces.push(await translate(piece, from, to))
  }
  return pieces.join(' ')
}

// Runs `text` through the language chain. Returns the final (garbled) English
// plus every intermediate hop for display. `translateFn(text, from, to)`
// overrides the chunk-level translator (used for the local Argos worker);
// codes arrive in roster notation.
export async function badTranslate(text, { fetchImpl = fetch, email, chain = CHAIN, translateFn } = {}) {
  const translate = translateFn ?? ((t, from, to) => mymemoryChunk(t, from, to, { fetchImpl, email }))
  const steps = [{ lang: chain[0], text }]
  let current = text
  for (let i = 0; i < chain.length - 1; i++) {
    current = await translateStep(current, chain[i], chain[i + 1], translate)
    steps.push({ lang: chain[i + 1], text: current })
  }
  return { text: current, steps }
}
