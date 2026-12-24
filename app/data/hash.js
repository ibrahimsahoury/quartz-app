// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/hash.js — one short text for a content, e.g. of a photo or of a payment: the same content always has the same one.
// ══════════════════════════════════════════════════════════════════════

// bytes: an ArrayBuffer. → 64 letters, e.g. '3f2a…'
export async function hashOfBytes(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// value: anything that JSON can write
export const hashOf = (value) => hashOfBytes(new TextEncoder().encode(JSON.stringify(value)));

// ════════════════════════════ END OF FILE ════════════════════════════
