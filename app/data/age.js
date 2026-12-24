// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/age.js — how long ago something was, by the phone's clock
// ══════════════════════════════════════════════════════════════════════

// Was it less than so long ago? ! A clock that was set back does not tell: then nobody knows, and the answer is no.
export function isYoung(at, longestMs, now = Date.now()) {
  const ageMs = now - at;
  return ageMs >= 0 && ageMs < longestMs;
}

// ═════════════════════════════ END OF FILE ════════════════════════════
