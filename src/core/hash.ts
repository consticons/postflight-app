const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, inner]) => [key, sorted(inner)]),
  );
};

/** JSON with sorted keys, so that the same content always gives the same text. */
export const canonical = (value: unknown): string => JSON.stringify(sorted(value));

/** SHA-256 as hex. Text is hashed as it is, everything else as canonical JSON. */
export async function sha(value: unknown): Promise<string> {
  const text = typeof value === 'string' ? value : canonical(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
