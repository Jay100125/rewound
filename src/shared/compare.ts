import { pickBy } from '../parser/persona'
import { fmt } from './format'

// a fitting, per-person comparison for the token count (≈1.33 tokens per word)
const BOOKS = [
  { name: 'the complete works of Shakespeare', tokens: 1.2e6 },
  { name: 'the whole Lord of the Rings trilogy', tokens: 6.4e5 },
  { name: 'all seven Harry Potter books', tokens: 1.45e6 },
  { name: 'the King James Bible', tokens: 1.05e6 },
  { name: 'every Sherlock Holmes story ever written', tokens: 8.8e5 },
  { name: 'War and Peace', tokens: 7.7e5 },
]
export function tokenComparison(total: number, seed: number) {
  if (total < 2.4e5) return { text: `about ${Math.max(1, Math.round(total / 1.2e5))} full-length novel${total >= 1.8e5 ? 's' : ''}` }
  const b = pickBy(BOOKS, seed, 3)
  const times = total / b.tokens
  return { text: times < 2 ? `about as long as ${b.name}` : `${b.name}, ${fmt(times)} times over` }
}

