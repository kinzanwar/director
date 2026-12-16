const surfaceWords = ['table', 'tabletop', 'counter', 'platform', 'surface', 'backdrop', 'wall', 'chair', 'stool']

export function surfaceWordCorrection(word: string) {
  if (word.length < 4 || surfaceWords.includes(word)) return undefined
  const matches = surfaceWords.filter((known) => {
    if (known.length === word.length) {
      const changes = [...word].map((letter, index) => letter === known[index] ? -1 : index).filter((index) => index >= 0)
      const [a, b] = changes
      return changes.length === 1 || (changes.length === 2 && b === a + 1 && word[a] === known[b] && word[b] === known[a])
    }
    const [shorter, longer] = word.length < known.length ? [word, known] : [known, word]
    return longer.length === shorter.length + 1 && [...longer].some((_, index) => longer.slice(0, index) + longer.slice(index + 1) === shorter)
  })
  return matches.length === 1 ? matches[0] : undefined
}

export function surfaceNameSuggestion(name: string) {
  const suggested = name.replace(/\b[a-z]+\b/gi, (word) => surfaceWordCorrection(word.toLowerCase()) ?? word)
  return suggested === name ? undefined : suggested
}
