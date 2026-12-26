// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/together.js — what is asked in one turn of the program goes to the database in one request, and comes back true at one moment.
//
//  A page asks for its lists side by side, and the pages that are read ahead ask together. Each question used to be a request of its own,
//  and after them one more for the moment, to know that nobody saved in between. Here they wait for the end of the turn, a few
//  thousandths of a second, and go together (read_together, supabase/migrations/…4100_read_together.sql).
//  ! It changes how a question travels and nothing else: each gets the answer or the refusal that it gets alone.
//    - A database without that door (one that did not get the part yet): every question goes alone, as before.
//    - One refusal refuses the request: then each of its questions is asked alone, and each learns its own.
//    - No answer at all (no internet): all of them learn that.
// ══════════════════════════════════════════════════════════════════════
import { ActionError } from './errors.js';

// ! A request answers when its slowest question is done, and the server works on several requests side by side.
const MOST_IN_ONE = 12;

// The questions of a request in the words of the door: one list, in which what hangs on a question (questions.js) stands right behind it and
// names it by its place
function listOf(questions) {
  const list = [];
  function add({ brings, hangsBy, ...words }, hangsOn) {
    const place = list.length;
    list.push(hangsBy === undefined ? words : { ...words, ids: { ...hangsBy, of: [hangsOn] } });
    brings.forEach((one) => add(one, place));
  }
  questions.forEach((question) => add(question));
  return list;
}

// next(): the next one of the answers, which have the order of that list. → { told: its answer, brought: the same for each that hangs on it }
function answerOf({ brings }, next) {
  const told = next();
  return { told, brought: brings.map((one) => answerOf(one, next)) };
}

// The questions of a connection that has no such door (the server of a check), one by one. moment: null, nobody knows at which one it was true
export const eachAlone = (connection) => Object.fromEntries(['readYear', 'readRows', 'readRowsOf', 'countRows', 'runAction'].map((name) =>
  [name, async (...values) => ({ told: await connection[name](...values), moment: null })]));

// send(yearId, questions) → { moment, answers }, or null when the database has no such door (readTogether in reading.js)
// → { ask(), isOpen(): did the door answer already? Then every answer brings its moment }
export function createTogether(send) {
  const waiting = new Map();   // a closed year, or null → what was asked in this turn: [{ question, askAlone, take(answer), fail(error) }]
  let isMissing = false;
  let isOpen = false;

  // Asks each of them alone. ! Each answer is its own then, and so is each failure
  const askEach = (asked) => asked.forEach(({ askAlone, take, fail }) => askAlone().then((told) => take({ told, moment: null }), fail));

  // asked: at most MOST_IN_ONE
  async function sendSome(yearId, asked) {
    try {
      const questions = asked.map(({ question }) => question);
      const answer = await send(yearId, listOf(questions));
      if (answer !== null) {
        isOpen = true;
        const next = () => answer.answers.shift();
        asked.forEach(({ question, take }) => take({ ...answerOf(question, next), moment: answer.moment }));
        return;
      }
      isMissing = true;
    } catch (error) {
      if (!(error instanceof ActionError) || error.isOffline) {
        asked.forEach(({ fail }) => fail(error));
        return;
      }
    }
    askEach(asked);
  }

  function sendAll(yearId) {
    const asked = waiting.get(yearId);
    waiting.delete(yearId);
    for (let start = 0; start < asked.length; start += MOST_IN_ONE) {
      sendSome(yearId, asked.slice(start, start + MOST_IN_ONE));
    }
  }

  return {
    isOpen: () => isOpen,

    // yearId: the closed year he looks at, or null · question: in the words of the door, or null when it has none for it (questions.js) ·
    // askAlone(): asks it as a request of its own. → { told: its answer, moment: at which it was true, or null when nobody knows,
    // brought: what came with it, as answerOf() tells it, or undefined }
    ask: (yearId, question, askAlone) => new Promise((take, fail) => {
      const asked = { question, askAlone, take, fail };
      if (question === null || isMissing) {
        askEach([asked]);
        return;
      }
      if (!waiting.has(yearId)) {
        waiting.set(yearId, []);
        setTimeout(sendAll, 0, yearId);
      }
      waiting.get(yearId).push(asked);
    }),
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
