// Owns the Argos python worker: a child process speaking newline-delimited
// JSON over stdio (scripts/argos_worker.py). No port, no daemon — it lives and
// dies with the node process.

import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { toArgosCode, fromArgosCode, LANGS } from './translate.js'

export class ArgosWorker {
  #proc = null
  #pending = new Map()
  #nextId = 1
  #spawnImpl

  constructor({ python, script, ldLibraryPath, spawnImpl } = {}) {
    this.#spawnImpl =
      spawnImpl ??
      (() =>
        spawn(python, [script], {
          env: { ...process.env, LD_LIBRARY_PATH: ldLibraryPath ?? process.env.LD_LIBRARY_PATH ?? '' },
          stdio: ['pipe', 'pipe', 'pipe'],
        }))
  }

  #ensure() {
    if (this.#proc) return
    this.#proc = this.#spawnImpl()
    createInterface({ input: this.#proc.stdout }).on('line', line => {
      let response
      try {
        response = JSON.parse(line)
      } catch {
        return // stray non-JSON noise on stdout
      }
      const entry = this.#pending.get(response.id)
      if (!entry) return
      this.#pending.delete(response.id)
      if (response.error) entry.reject(new Error(response.error))
      else entry.resolve(response)
    })
    this.#proc.on('exit', code => {
      this.#proc = null
      for (const { reject } of this.#pending.values()) {
        reject(new Error(`argos worker exited (code ${code})`))
      }
      this.#pending.clear()
    })
    this.#proc.on('error', err => {
      this.#proc = null
      for (const { reject } of this.#pending.values()) reject(err)
      this.#pending.clear()
    })
  }

  #request(payload) {
    this.#ensure()
    const id = this.#nextId++
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject })
      this.#proc.stdin.write(JSON.stringify({ ...payload, id }) + '\n')
    })
  }

  // Installed languages, in roster codes, restricted to the roster.
  async langs() {
    const { langs } = await this.#request({ op: 'langs' })
    return langs.map(fromArgosCode).filter(code => LANGS[code])
  }

  // Translates one chunk; from/to arrive in roster codes.
  async translate(text, from, to) {
    const { translatedText } = await this.#request({
      op: 'translate',
      q: text,
      source: toArgosCode(from),
      target: toArgosCode(to),
    })
    return translatedText
  }

  stop() {
    this.#proc?.kill()
    this.#proc = null
  }
}
