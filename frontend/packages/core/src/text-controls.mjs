/** Preserve each contract's C0/DEL policy without embedding control bytes in regexes. */
export function hasAsciiControl(value, { allowWhitespace = false, includeDelete = true } = {}) {
  for (const character of value) {
    const code = character.charCodeAt(0)
    if ((includeDelete && code === 127) || (code < 32 && (!allowWhitespace || ![9, 10, 13].includes(code)))) return true
  }
  return false
}
