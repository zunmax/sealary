/** The pause in milliseconds after try number `attempt`, counted from 0: three times as long after each, up to
`longestMs`. It is a random part of that, half at least, so that clients which failed together do not return together. */
export const backoff = (attempt: number, firstMs: number, longestMs: number): number =>
  Math.min(firstMs * 3 ** attempt, longestMs) * (0.5 + Math.random() / 2);
