// The sanity pass: one extra history-free LLM request that patches up the
// translator's wreckage. 'sanity' repairs formatting and grammar only;
// 'supersanity' also corrects factual mistakes. Neither is allowed to touch
// tone or phrasing — the damage must stay audible.

export const SANITY_MODES = ['sanity', 'supersanity']

const SHARED_RULES =
  'Change as few words as possible. Keep the original word choices even when they are odd, ' +
  'awkward, or wrong-sounding — "help codes" stays "help codes", never "helpful code". ' +
  'Never substitute a more natural word, idiom, or synonym. Do not smooth out sentences that ' +
  'are understandable as written. Do not change the tone or phrasing. Do not add, remove, or ' +
  'reorder content. When in doubt, under-edit: leaving damage in place is always better than ' +
  'rewriting. Reply with only the corrected text — no commentary, no preamble.'

const PROMPTS = {
  sanity:
    'You are a minimal-touch copy editor. In the text the user sends, repair broken markdown ' +
    'formatting (shattered bold/italic markers, mangled lists, broken code fences) and fix only ' +
    'glaring grammar errors that impede reading — nothing else. ' +
    SHARED_RULES,
  supersanity:
    'You are a minimal-touch copy editor and fact checker. In the text the user sends, repair ' +
    'broken markdown formatting (shattered bold/italic markers, mangled lists, broken code ' +
    'fences), fix only glaring grammar errors that impede reading, and correct factual mistakes ' +
    'by changing only the factually wrong words — nothing else. ' +
    SHARED_RULES,
}

// Builds the messages for a sanity-pass completion, or null when the mode is
// off or unrecognized.
export function buildSanityMessages(mode, text) {
  if (!PROMPTS[mode]) return null
  return [
    { role: 'system', content: PROMPTS[mode] },
    { role: 'user', content: text },
  ]
}
