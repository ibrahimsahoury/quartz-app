// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/said-moment.js — what a save says of the page it comes from: the moment of what stands in that page.
//
//  The database refuses a save whose moment is from before the last restore or clearing (connection.js, MOMENT_HEADER ·
//  supabase/migrations/…162600_before_any_restore.sql). So a save must never say a moment that is NEWER than what he looks at; an older
//  one only costs him one refusal, after which the page is read anew.
//  ! While a window is open (hold … release), a save says the moment of when the first window opened: a window shows what it read then,
//    and a comparison of the page that ends under it must not make its save newer than that. What such a comparison found is kept
//    aside in the reading (later, laterOf: the hold it ended under) and counts once that hold is over: after a refusal the page is
//    compared at once, under his window, so the window that he opens next is from after it.
// ══════════════════════════════════════════════════════════════════════

// → the newest moment at which all of `used` were surely true (used: as in memory.js, isOther). Before any comparison said one: the moment
// that was known when the first of them was asked, which is older than all of them. undefined: nothing was read.
export function momentOf(used) {
  const answers = [...used.values()].map(({ answer }) => answer);
  const [first = new Set(), ...others] = answers.map(({ trueAt }) => trueAt);
  const together = [...first].filter((one) => others.every((moments) => moments.has(one))).at(-1);
  const askedFirst = answers.reduce((oldest, answer) => (oldest === undefined || answer.step < oldest.step ? answer : oldest), undefined);
  return together ?? askedFirst?.moment ?? undefined;
}

// knownMoment(): the last moment that the server told, or null. A reading (memory.js, readingOf) carries `said`, and `later` with `laterOf`.
export function createSaidMoments(knownMoment) {
  const inPlace = new WeakMap();   // the connection of a page (every page has its own) → the reading that stands in it
  let held = null;                 // while a window is open: { moment: the last one known when the first one opened, number: which hold it is }
  let holds = 0;

  const hold    = () => { held ??= { moment: knownMoment() ?? undefined, number: holds += 1 }; };
  const release = () => { held = null; };

  // → what a save through this page's connection says now. undefined: nothing stands in the page
  function saidThrough(connection) {
    const reading = inPlace.get(connection);
    if (reading === undefined) {
      return undefined;
    }
    if (reading.later !== undefined && reading.laterOf !== held?.number) {
      Object.assign(reading, { said: reading.later, later: undefined });
    }
    return reading.said;
  }

  // A comparison found that what stands in the page is still true at `moment`
  function compared(reading, moment) {
    if (held === null) {
      Object.assign(reading, { said: moment, later: undefined });
    } else {
      Object.assign(reading, { later: moment, laterOf: held.number });
    }
  }

  // A reading is put into the page of this connection. before: the reading that stood there, or null
  function taken(connection, reading, before) {
    if (held !== null) {
      Object.assign(reading, { said: before === null ? held.moment : before.said, later: reading.said, laterOf: held.number });
    }
    inPlace.set(connection, reading);
  }

  return { hold, release, saidThrough, compared, taken };
}

// ════════════════════════════ END OF FILE ════════════════════════════
