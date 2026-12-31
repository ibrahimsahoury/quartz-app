// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/answers.js — what the server answered, each answer by its question, for as long as the program is open (memory.js).
//  An answer: { text, askedAt, step, timesForgotten: when it was asked, moment: the one at which it was true, or else the one known when it was
//  asked, trueAt: the moments at which this text was surely true, brought: the questions that were answered with it (questions.js, 3) }
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';

const MAX_AGE_MS  = 60 * 60 * 1000;     // what is older is read anew before it is shown
const MAX_LETTERS = 20 * 1000 * 1000;   // of all answers together: then the one that was used longest ago goes

// The same limit for what stands on an open page, and for a file, while the server can't be asked. readAt: when it was last known to be true
export const isTooOld = (readAt, now = Date.now()) => !isYoung(readAt, MAX_AGE_MS, now);

// now: the phone's clock
export function createAnswers(now) {
  const answers = new Map();   // question → answer; the one used last at the end
  let letters = 0;
  let timesForgotten = 0;

  function drop(question) {
    letters -= answers.get(question)?.text.length ?? 0;
    answers.delete(question);
  }

  function keep(question, answer) {
    drop(question);
    answers.set(question, answer);
    letters += answer.text.length;
    for (const oldest of answers.keys()) {
      if (letters <= MAX_LETTERS) {
        return;
      }
      drop(oldest);
    }
  }

  // told: what a question was answered with · itsMoment: at which it was true, or null when nobody knows. asked: when it was asked ·
  // brought: the questions that were answered with it. → the answer
  function answerOf(question, told, itsMoment, asked, brought = []) {
    const text = JSON.stringify(told ?? null);
    const kept = answers.get(question);
    const trueAt = kept?.text === text ? kept.trueAt : new Set();   // the same text was true at the same moments
    if (itsMoment !== null) {
      trueAt.add(itsMoment);
    }
    return { ...asked, text, moment: itsMoment ?? asked.moment, trueAt, brought };
  }

  // ! Nobody signed out since it was asked, and a slow answer never replaces a newer one
  function keepIfNewest(question, answer) {
    if (answer.timesForgotten === timesForgotten && answer.step > (answers.get(question)?.step ?? 0)) {
      keep(question, answer);
    }
  }

  // The answer that was kept, when it is young and accepts(it). Or undefined
  function find(question, accepts) {
    const answer = answers.get(question);
    if (answer === undefined || isTooOld(answer.askedAt, now()) || !accepts(answer)) {
      return undefined;
    }
    keep(question, answer);   // it is the one used last
    return answer;
  }

  // Somebody else signs in, or his permissions changed.
  function forget() {
    timesForgotten += 1;
    answers.clear();
    letters = 0;
  }

  return { answerOf, keepIfNewest, find, forget, timesForgotten: () => timesForgotten };
}

// ════════════════════════════ END OF FILE ════════════════════════════
