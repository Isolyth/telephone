# ☎ telephone

An LLM chat where every assistant reply is fed through a deliberately terrible
translation chain — en → 中文 → français → kiswahili → en by default — before
you see it. The **languages** button in the header opens a picker: stack as
many hops as you like, click a chip to remove one; the chain persists in
localStorage. Text is translated in 500-character chunks, which severs context
between them and makes everything worse. That is the point.

Two translation backends (`TRANSLATOR` in `.env`: `auto` | `argos` | `mymemory`):

- **argos** — local Argos Translate models driven by a python worker
  (`scripts/argos_worker.py`) that `server.js` spawns over stdio: no port, no
  daemon, unlimited, offline, ~2s per reply warm. Argos pivots every
  non-English pair through English internally — free bonus degradation. The
  language roster shrinks to whatever models are installed.
- **mymemory** — the free public MyMemory API (~80 languages, daily quota).
- **auto** (default) prefers argos, falls back to mymemory when the worker or
  its models are missing.

Argos setup: `uv venv .venv && uv pip install --python .venv/bin/python
argostranslate`, then install models (en↔code pairs, ~200MB per language):

```
.venv/bin/python scripts/install_models.py zh fr ja ru de es ar fi ko it pt tr hu th hi id fa uk pl sv eo
```

On NixOS the manylinux wheels need a libstdc++ on the loader path — set
`ARGOS_LD_LIBRARY_PATH` in `.env` to a nix-store gcc lib dir (already done
here); elsewhere leave it unset.

Messages render markdown via a small built-in XSS-safe renderer
(`public/markdown.js`) — headings, lists, code, quotes, links, emphasis.
Whether the markdown *survives* the translation chain is its own problem.

The **corrupt the model's memory** toggle controls whether the text you saw
replaces the model's own words in the conversation history. With it on, the
model only ever remembers what the translator did to it, and the conversation
decays turn by turn. Each reply has a *what actually happened here* disclosure
showing the original, every intermediate hop, and any repair pass.

The **sanity** toggle adds one extra history-free request to the same model:
fix broken formatting and obvious grammar, touch nothing else.
**supersanity** does the same and also corrects factual mistakes — tone and
phrasing stay sacred either way. The two are mutually exclusive; whichever
ran, its output is what you see and what enters corrupted history.
**reset chat** forgets the whole conversation.

## Run

```
npm start        # http://localhost:3000
npm test         # node:test suite for the chunker, chain, and history logic
```

Configuration lives in `.env`:

- `OPENROUTER_API_KEY` — required
- `OPENROUTER_MODEL` — model slug (default `openai/gpt-5.6-luna`)
- `MYMEMORY_EMAIL` — optional; raises MyMemory's free quota to 50k chars/day
- `PORT` — default 3000

Zero npm dependencies: built-in `fetch`, `node:http`, `node:test`, hand-rolled
`.env` parsing, vanilla frontend. The full language roster lives in `LANGS` in
`src/translate.js`; `/api/langs` serves the subset the active backend can
actually do, and the tagline says which backend that is.
