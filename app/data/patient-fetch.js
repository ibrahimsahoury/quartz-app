// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/patient-fetch.js — fetch() that gives up: where the internet is weak, a request can hang for minutes without a word.
// ══════════════════════════════════════════════════════════════════════
const LONGEST_SILENCE_MS = 20_000;

// Here nothing arrives until the whole work is done: a photo on its way up, a photo being read, a whole year being copied.
const LONG_WORKS = [
  '/storage/v1/object/', '/functions/v1/assistant', '/rpc/backup_data', '/rpc/restore_backup', '/rpc/close_year',
  '/rpc/reset_movements', '/rpc/reset_openings', '/rpc/clear_everything',
];
const LONGEST_WORK_MS = 180_000;

const NO_CONTENT = 204;   // done, and there is nothing to read

// The same as fetch(), but it fails after so long without a sign of life. An answer that still arrives, however slowly, is waited for.
export async function patientFetch(address, options) {
  const isLongWork = LONG_WORKS.some((path) => String(address).includes(path));
  const giveUp = new AbortController();
  let alarm;
  const waitAgain = () => {
    clearTimeout(alarm);
    alarm = setTimeout(() => giveUp.abort(), isLongWork ? LONGEST_WORK_MS : LONGEST_SILENCE_MS);
  };

  waitAgain();
  const answer = await fetch(address, { ...options, signal: giveUp.signal }).finally(() => clearTimeout(alarm));
  if (answer.body === null || answer.status === NO_CONTENT) {
    return answer;
  }
  waitAgain();
  const body = answer.body.pipeThrough(new TransformStream({
    transform: (piece, reader) => { waitAgain(); reader.enqueue(piece); },
    flush: () => clearTimeout(alarm),
  }));
  return new Response(body, answer);   // with the same status and headers
}

// ════════════════════════════ END OF FILE ════════════════════════════
