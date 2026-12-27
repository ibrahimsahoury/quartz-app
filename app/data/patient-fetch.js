// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/patient-fetch.js — fetch() that gives up: where the internet is weak, a request can hang for minutes without a word.
//  The few long works are waited for longer, and whoever waits is told that the server is silent (app/ui/windows.js).
//  ! And what Supabase's library would take for a yes, although it is a failure, reaches it as a failure (withoutFalseYes).
// ══════════════════════════════════════════════════════════════════════
export const LONGEST_SILENCE_MS = 20_000;

// Here nothing arrives until the whole work is done: a photo on its way up, a photo being read, a whole year being copied.
const LONG_WORKS = [
  '/storage/v1/object/photos/', '/functions/v1/assistant', '/rpc/backup_data', '/rpc/add_restore_part', '/rpc/restore_backup',
  '/rpc/close_year', '/rpc/reset_movements', '/rpc/reset_openings', '/rpc/clear_everything', '/rpc/what_became_of_work',
];
const LONGEST_WORK_MS = 180_000;

const NO_CONTENT = 204;   // done, and there is nothing to read
const NOT_FOUND  = 404;
const NO_GATEWAY = 502;   // whoever is on the way got no answer from the server behind him

const silenceListeners = new Set();

// tell() is called when a long work has heard nothing from the server for LONGEST_SILENCE_MS and goes on waiting. → a function that ends it
export function listenToSilence(tell) {
  silenceListeners.add(tell);
  return () => silenceListeners.delete(tell);
}

// The library takes a 404 whose body is empty, or a list, for a yes (postgrest-js, issue 295): what was never saved would read as saved.
// The database says in an object why it refuses, so such a 404 comes from something on the way, and goes on as what it is: nobody answered.
async function withoutFalseYes(answer) {
  if (answer.status !== NOT_FOUND) {
    return answer;
  }
  const text = await answer.text();
  const isFalseYes = text.trim() === '' || text.trim().startsWith('[');
  return new Response(text, { status: isFalseYes ? NO_GATEWAY : NOT_FOUND, headers: answer.headers });
}

// The same as fetch(), but it fails after so long without a sign of life. An answer that still arrives, however slowly, is waited for.
// options.signal: whoever asks may cut it before that, also in the middle of the answer
export async function patientFetch(address, options) {
  const isLongWork = LONG_WORKS.some((path) => String(address).includes(path));
  const giveUp = new AbortController();
  const asker = options?.signal;
  let alarm;
  const stop = () => giveUp.abort();
  const endWatch = () => {
    clearTimeout(alarm);
    asker?.removeEventListener('abort', stop);
  };
  const tellAndGoOn = () => {
    silenceListeners.forEach((tell) => tell());
    alarm = setTimeout(stop, LONGEST_WORK_MS - LONGEST_SILENCE_MS);
  };
  const waitAgain = () => {
    clearTimeout(alarm);
    alarm = setTimeout(isLongWork ? tellAndGoOn : stop, LONGEST_SILENCE_MS);
  };

  asker?.addEventListener('abort', stop);
  if (asker?.aborted) {
    stop();
  }
  waitAgain();
  const answer = await fetch(address, { ...options, signal: giveUp.signal }).catch((error) => { endWatch(); throw error; });
  if (answer.body === null || answer.status === NO_CONTENT) {
    endWatch();
    return withoutFalseYes(answer);
  }
  waitAgain();
  const { readable, writable } = new TransformStream({ transform: (piece, reader) => { waitAgain(); reader.enqueue(piece); } });
  // However the answer ends, whole or broken off, nobody waits for it any more. Its failure reaches whoever reads it, so it is not told here.
  answer.body.pipeTo(writable).catch(() => {}).finally(endWatch);
  return withoutFalseYes(new Response(readable, answer));   // with the same status and headers
}

// ════════════════════════════ END OF FILE ════════════════════════════
