// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/own-session.js — what was asked for one session is answered to that session only
//
//  He signs out, or the program sends him out, while a question of his is still on its way; maybe somebody else signs in after him. What
//  comes back then is for nobody. A read and every refusal end without a word (LEFT in errors.js), so no window of the one before comes up
//  over the login page or over the next person's work.
//  ! What a SAVE answers is still told, to whoever stands there: it went in, and whoever is not told enters it a second time.
//  ! A page belongs to the session it was made in (ofNow): what it asks after that one ended, the second step of a save whose first
//    answer came late, is not sent at all. It would go out under the name of whoever signed in next.
//  ! The leavings that are counted here are those of this window. Another employee may sign in from another window of the phone while this one is
//    still at work: then nothing is sent from here either, and he reads why (otherIn in errors.js), because he pressed something.
// ══════════════════════════════════════════════════════════════════════
import { ActionError, LEFT, ofReading, otherIn, whileWanted } from './errors.js';

// isOtherIn(): does the phone keep the session of another employee by now? (session.js)
// → { begin(), reading(ask), saving(ask), ofNow() } for one window of the phone
export function createOwnSession(isOtherIn = () => false) {
  let number = 0;   // grows whenever somebody leaves this phone: a session is one stay, from that moment to the next leaving

  // → a function: is the session of this moment still the one?
  function sessionOfNow() {
    const mine = number;
    return () => number === mine;
  }

  // What ended with its session is said without a word. isOffline: its answer never came, so nobody knows if it went in
  const left = (isOffline = false) => new ActionError('', isOffline, LEFT);

  // The questions of one session. isHis(): is that session still the one of this phone?
  function questionsOf(isHis) {
    // ! asked after its session ended, or while the phone is another employee's: nothing is sent
    async function send(ask) {
      if (!isHis()) {
        throw left();
      }
      if (isOtherIn()) {
        throw otherIn();
      }
      return ask();
    }

    return {
      // ask(): a question that only reads. → its answer, or LEFT when its session is gone by then. Its failure speaks of no save (ofReading)
      reading: (ask) => whileWanted(isHis, () => send(ask).catch((error) => { throw ofReading(error); })),

      // ask(): something that saves. → its answer, also when its session is gone by then; a refusal of such a one ends as LEFT, and one
      // whose answer never came stays one whose answer never came
      saving: async (ask) => {
        try {
          return await send(ask);
        } catch (error) {
          if (isHis() || !(error instanceof ActionError)) {
            throw error;
          }
          throw left(error.isOffline);
        }
      },
    };
  }

  return {
    // Whoever was signed in leaves: what is still on its way, and every page that was made in his time, belongs to the session before.
    begin: () => { number += 1; },

    // What the program itself asks, outside of every page: for the session of the moment in which it asks
    reading: (ask) => questionsOf(sessionOfNow()).reading(ask),
    saving: (ask) => questionsOf(sessionOfNow()).saving(ask),

    // → { reading(ask), saving(ask) } for a page that is made now: all that it ever asks is of the session of this moment
    ofNow: () => questionsOf(sessionOfNow()),
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
