// Turns the client's turn list into the messages array sent to the model.
// Assistant turns carry every version of the text; `replaceHistory` decides
// whether the model sees its own words or what the user actually saw — the
// sanitized text when a sanity pass ran, otherwise the raw mangled one.
export function buildMessages(turns, replaceHistory) {
  return turns.map(turn => {
    if (turn.role === 'assistant') {
      const shown = turn.sanitized ?? turn.mangled
      const content = replaceHistory && shown ? shown : turn.original
      return { role: 'assistant', content }
    }
    return { role: turn.role, content: turn.content }
  })
}
