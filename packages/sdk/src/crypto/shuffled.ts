/** A new order from a CSPRNG: each item goes to a random place among those before it. The modulo bias over at most 400
items is below 2^-23. */
export function shuffled<T>(items: T[]): T[] {
  const random = new DataView(crypto.getRandomValues(new Uint8Array(4 * items.length)).buffer);
  const out: T[] = [];
  for (const [i, item] of items.entries()) out.splice(random.getUint32(4 * i) % (i + 1), 0, item);
  return out;
}
