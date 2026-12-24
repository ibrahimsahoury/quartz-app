// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/turns.js — the turns of the program: did something end without waiting for anything outside? (memory.js, runKept)
// ══════════════════════════════════════════════════════════════════════
const TURN_STEPS = 10000;   // waits of one turn of the program; a load from what is kept takes some dozens (endsInThisTurn)

// → a promise that ends when a new turn of the program begins: nothing that was under way is in the middle of its steps then.
// ! Not a timer: a check may hold the clock.
export function nextTurn() {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

// → did it end without leaving this turn of the program? It did when it waited for nothing outside (no server, no clock, no other reading):
// then no answer of the server and no press of his came in between. e.g. a load whose answers are all kept → true; one that asks → false
export async function endsInThisTurn(promise) {
  let isEnded = false;
  const mark = () => { isEnded = true; };
  promise.then(mark, mark);
  for (let step = 0; step < TURN_STEPS && !isEnded; step += 1) {
    await null;
  }
  return isEnded;
}

// ════════════════════════════ END OF FILE ════════════════════════════
