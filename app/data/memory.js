// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/memory.js — what the pages read before, kept while the program is open; and is all that a page shows true together?
//
//  A page puts its numbers together from several answers, and somebody may save between two of them: an account of 100 beside a statement
//  of 80. So each answer is kept with the moment that the server told before it was asked (connection.readMoment): for as long as the server
//  tells the same moment nobody saved anything, and the answer is true. When it tells another one, the answers are asked for again.
//
//  ! What a page gets always belongs together: load() only reads, and answers with a function that puts what it read into the page. That one is
//  called when it is known that all of it was true at one moment, and never before.
//
//  Each page has a connection of its own (connectionFor):
//    read(load)        for opening a page: what was read before, at once, or else the server's answers. isOther() tells whether it is still true
//    readTrue(load)    for a page that work begins on, and for reading a page anew: all of it is true now
//    atOneMoment(work) the same for a window or a file: work(connection) asks through the connection that it is given
//    readMore(work)    the same for more of the page itself, e.g. its next cards: from then on isOther() looks at that too
//  Any other question waits for the server.
//  ! What he pressed on a page ends when he leaves it: a window whose numbers were still being read never opens over another page. Only what is
//  read ends so (whileWanted in errors.js); what was sent to be saved goes on, and he is told.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THE ANSWERS
//    2. ARE THEY TRUE?
//    3. THE CONNECTION OF A PAGE
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';
import { ActionError, stillChanging, whileWanted } from './errors.js';
import { questionOf, READING } from './questions.js';
import { createSaidMoments, momentOf } from './said-moment.js';
import { endsInThisTurn, nextTurn } from './turns.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THE ANSWERS
// ──────────────────────────────────────────────────────────────────────
const MAX_AGE_MS       = 60 * 60 * 1000;     // what is older is read anew before it is shown
const MAX_LETTERS      = 20 * 1000 * 1000;   // of all answers together: then the one that was used longest ago goes
const PHOTO_ADDRESS_MS = 50 * 60 * 1000;     // the address of a photo works for an hour (connection.js)
const MOST_TRIES       = 5;

// The same limit for what stands on an open page, and for a file, while the server can't be asked. readAt: of a reading (readingOf)
export const isTooOld = (readAt) => !isYoung(readAt, MAX_AGE_MS);

// connection: the program's · onSaved(): called after every save · now: the phone's clock ·
// onOld(): what he sees on the page may be old, because the server refused a save, or a window read something else than what was kept ·
// rememberPlace(): → a function, is he still on the page where he was then? (ui/pages.js)
export function createMemory({ connection: programConnection, onSaved = () => {}, onOld = () => {}, rememberPlace = () => () => true, now = Date.now }) {
  // question → { text, askedAt, step, timesForgotten: when it was asked, moment: the one known then,
  //              trueAt: the moments at which this text was surely true }
  const answers = new Map();          // the one used last at the end
  const onTheirWay = new Map();       // question → { step, moment, answering: the promise of its answer }
  const photoAddresses = new Map();   // path → { address, askedAt }
  let letters = 0;
  let timesForgotten = 0;
  let moment = null;                  // the last one that the server told
  let learning = Promise.resolve();   // ends when the moment that is being asked for is known: learnMoment()
  // ! The order of questions and saves is counted. The clock doesn't tell it: a phone's clock can be set back, or stand still between two.
  let steps = 0;
  let savedAtStep = 0;                // his last save

  function nextStep() {
    steps += 1;
    return steps;
  }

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

  // The answer that was kept, when it is young and accepts(it). Or undefined
  function find(question, accepts) {
    const answer = answers.get(question);
    if (answer === undefined || !isYoung(answer.askedAt, MAX_AGE_MS, now()) || !accepts(answer)) {
      return undefined;
    }
    keep(question, answer);   // it is the one used last
    return answer;
  }

  // Asks the server, and keeps its answer. → the answer
  async function ask(question, askServer) {
    const asked = { step: nextStep(), askedAt: now(), moment, timesForgotten };
    const answering = askServer().then((told) => {
      const text = JSON.stringify(told ?? null);
      const kept = answers.get(question);
      return { ...asked, text, trueAt: kept?.text === text ? kept.trueAt : new Set() };   // the same text was true at the same moments
    });
    onTheirWay.set(question, { ...asked, answering });
    try {
      const answer = await answering;
      const isHis = asked.timesForgotten === timesForgotten;   // nobody signed out meanwhile
      const isNewest = asked.step > (answers.get(question)?.step ?? 0);   // a slow answer never replaces a newer one
      if (isHis && isNewest) {
        keep(question, answer);
      }
      return answer;
    } finally {
      if (onTheirWay.get(question)?.answering === answering) {
        onTheirWay.delete(question);
      }
    }
  }

  // The same, but one that is on its way is good enough when accepts(it).
  function askOrJoin(question, askServer, accepts) {
    const asked = onTheirWay.get(question);
    return asked !== undefined && accepts(asked) ? asked.answering : ask(question, askServer);
  }

  const isAddressKnown = (path) => photoAddresses.has(path) && isYoung(photoAddresses.get(path).askedAt, PHOTO_ADDRESS_MS, now());

  // A photo keeps its address for as long as that works, so the phone doesn't fetch the photo again. → Map of path → address
  async function addressesOf(paths) {
    const askedAt = now();
    const missing = paths.filter((path) => !isAddressKnown(path));
    for (const [path, address] of await programConnection.photoAddresses(missing)) {
      photoAddresses.set(path, { address, askedAt });
    }
    return new Map(paths.filter((path) => photoAddresses.has(path)).map((path) => [path, photoAddresses.get(path).address]));
  }

  // Somebody else signs in, or his permissions changed.
  function forget() {
    timesForgotten += 1;
    answers.clear();
    onTheirWay.clear();
    photoAddresses.clear();
    letters = 0;
  }

  // ────────────────────────────────────────────────────────────────────
  //  2. ARE THEY TRUE?
  // ────────────────────────────────────────────────────────────────────
  // When the program opens, and after a save, nobody knows the moment. ! What is asked before it is known would be asked for twice, because nobody
  // could tell since when it is true: so every reading waits for it (finish).
  function learnMoment() {
    const takeMoment = momentQuestion();
    learning = programConnection.readMoment().then(takeMoment, (error) => {
      if (!(error instanceof ActionError)) {   // without internet the reading finds that out by itself
        throw error;
      }
    });
    return learning;
  }

  // The moment comes with three questions: after his save (learnMoment), with the account, which is asked every 20 seconds and with
  // every page (main.js), and when a page is compared (isOther). Their answers may come in another order than they were asked in.
  let momentQuestions = 0;   // how many of them were sent
  let momentFrom = 0;        // the number of the one that told `moment`

  // Called BEFORE such a question is sent. → the function that takes its answer (the moment, or null when none came with it): that
  // moment is the known one from then on, unless a question that was sent LATER has told one already. That one is taken for the newer,
  // and this one is dropped: an answer that comes late puts no older moment over a newer one.
  // ! Dropping is safe, also when the dropped one was read later after all (two questions on their way at once): every moment that was
  //   read before a question is asked may label its answer, and an older one only costs a second round.
  function momentQuestion() {
    momentQuestions += 1;
    const number = momentQuestions;
    return (told) => {
      if (told !== null && number > momentFrom) {
        [moment, momentFrom] = [told, number];
      }
    };
  }

  const isStillTrue = ({ moment: itsMoment }) => itsMoment === moment;

  // used: as in isOther(). What was asked before the last known moment is asked for again. → did something else come?
  async function isAnsweredOtherwise(used) {
    const older = [...used].filter(([, { answer }]) => !isStillTrue(answer));
    const newer = await Promise.all(older.map(([question, { askServer, again }]) => again ?? ask(question, askServer)));
    for (const [index, [, one]] of older.entries()) {
      if (newer[index].text !== one.answer.text) {
        return true;
      }
      Object.assign(one, { answer: newer[index], again: undefined });
    }
    return false;
  }

  // used: what a page was made of, question → { askServer, answer, again: the promise of a newer answer when it is on its way }.
  // → false: all of it is true at the moment that the server tells now.
  // ! What was asked for again may come as it was, each time, and still have been something else in between, e.g. a purchase that was cancelled and
  // saved again: only the server knows whether anybody saved meanwhile. When others save all the time nobody can tell, and it is not shown.
  // One answer alone belongs to nothing else.
  async function isOther(used) {
    for (let tries = 0; tries < MOST_TRIES; tries += 1) {
      if (used.size === 0) {
        return false;
      }
      if (await isAnsweredOtherwise(used)) {
        return true;
      }
      const takeMoment = momentQuestion();   // ! the known one is then this one or one that was asked for later: read after these answers came
      takeMoment(await programConnection.readMoment());
      if ([...used.values()].every(({ answer }) => isStillTrue(answer))) {
        used.forEach(({ answer }) => answer.trueAt.add(moment));
        return false;
      }
    }
    if (used.size > 1) {
      throw stillChanging();
    }
    return false;
  }

  // Is there a moment at which all of these were true? Known without asking: they may be old, but they belong together. One answer always does.
  function areTogether(used) {
    const [first, ...others] = [...used.values()].map(({ answer }) => answer.trueAt);
    return others.length === 0 || [...first].some((one) => others.every((moments) => moments.has(one)));
  }

  // ────────────────────────────────────────────────────────────────────
  //  3. THE CONNECTION OF A PAGE
  // ────────────────────────────────────────────────────────────────────
  const isSinceHisSave = ({ step }) => step > savedAtStep;
  const isAny          = () => true;

  // How load() or a window gets its answers: { find(question): what the phone knows, or undefined, accepts(asked): is one that is on its way good
  // enough?, mayAsk: may the server be asked for the others?, used: what it was answered, as in isOther(),
  // isEnded: what read through it has ended (finish), so nothing more may be asked through it (boundTo) }
  const asking  = (accepts) => ({ find: (question) => find(question, accepts), accepts, mayAsk: true, used: new Map(), isEnded: false });
  const knowing = (findIn) => ({ find: findIn, accepts: () => false, mayAsk: false, used: new Map(), isEnded: false });

  // Marks when something was saved, before and after: a page may have been opened while it was on its way.
  function saving(save) {
    return async (...values) => {
      savedAtStep = nextStep();
      try {
        return await save(...values);
      } catch (error) {
        if (!error.isOffline) {
          onOld();
        }
        throw error;
      } finally {
        savedAtStep = nextStep();
        learnMoment();
        onSaved();
      }
    };
  }

  // What a save says of the page it comes from, and what an open window holds back (said-moment.js)
  const saidMoments = createSaidMoments(() => moment);

  // The same connection, whose questions are answered by answerTo(question, askServer). yearId: the closed year he looks at, or null
  function connectionThrough(connection, yearId, answerTo) {
    const said = () => saidMoments.saidThrough(connection);
    const saveAction = saving((name, values) => connection.runAction(name, values, said()));
    return {
      ...connection,
      readRows:   (source, options) => answerTo(questionOf(yearId, source, options), () => connection.readRows(source, options)),
      readRowsOf: (source, column, ids, options) =>
        answerTo(questionOf(yearId, source, options, column, ids), () => connection.readRowsOf(source, column, ids, options)),
      readYear:   () => answerTo(JSON.stringify([yearId, 'year']), connection.readYear),
      photoAddresses: addressesOf,
      saveRow:    saving((table, row) => connection.saveRow(table, row, said())),
      deleteRow:  saving((table, record) => connection.deleteRow(table, record, said())),
      runAction: (name, values) => (READING.includes(name)
        ? answerTo(JSON.stringify([yearId, name, values]), () => connection.runAction(name, values))
        : saveAction(name, values)),
    };
  }

  // → rows, a number… ! While the server may not be asked, an answer that is not there is a failure of the whole reading (findKept).
  async function answerIn(reading, question, askServer) {
    const kept = reading.find(question);
    if (kept === undefined && !reading.mayAsk) {
      throw new Error(`not kept: ${question}`);
    }
    const one = { askServer, answer: kept ?? await askOrJoin(question, askServer, reading.accepts) };
    if (reading.mayAsk && !isStillTrue(one.answer)) {
      one.again = askOrJoin(question, askServer, isStillTrue);   // together with what the page asks for the first time: isOther() needs it
      one.again.catch(() => {});   // told where it is waited for
    }
    reading.used.set(question, one);
    return JSON.parse(one.answer.text);
  }

  // Runs what reads through this reading. → { result, used, failure: its error or undefined }. ! Answers that are not true together may not
  // even fit together, e.g. an order of a customer who was added meanwhile: whether the failure is a real one is known when they are.
  async function finish(reading, work) {
    if (reading.mayAsk) {
      await learning;
    }
    try {
      return { used: reading.used, result: await work() };
    } catch (failure) {
      if (failure.isOffline) {
        throw failure;
      }
      return { used: reading.used, failure };
    } finally {
      reading.isEnded = true;
    }
  }

  // Runs it until all that it was answered is true at one moment. → its last { result, used }
  // isEnough(used): is it good without asking the server once more? onChange(): called when the server told something else than what was read
  async function untilTrue(runOnce, { isEnough = () => false, onChange = () => {} } = {}) {
    for (let tries = 0; tries < MOST_TRIES; tries += 1) {
      const run = await runOnce();
      if (isEnough(run.used) || !(await isOther(run.used))) {
        if (run.failure !== undefined) {
          throw run.failure;
        }
        return run;
      }
      onChange();
    }
    throw stillChanging();
  }

  // yearId: the closed year he looks at, or null
  function connectionFor(yearId) {
    const connection = programConnection.inYear(yearId);
    let opening = null;   // the reading of the page itself, while load() runs
    let shown = null;     // what stands in the page: { used, as in a reading, readAt: when it was last known to be true, step, timesForgotten }

    // What he pressed for, read outside of load(). → what read() gives, but only while he is still on this page
    const whileHere = (read) => whileWanted(rememberPlace(), read);

    const answerTo = (question, askServer) => (opening === null
      ? whileHere(async () => JSON.parse((await ask(question, askServer)).text)) : answerIn(opening, question, askServer));

    // The connection that a load is given: what it asks through it is answered, and compared, by that load's own reading, whoever stands in
    // `opening` by then. ! Only a load that reads through it has that; one that reads through the page's connection is answered as before
    // (answerTo). When every page reads through it, `opening` and the turn of runKept() go away (docs/database.md).
    // ! It must not outlive its load: what a button or a window asks later goes through the page's connection. A screen that kept this one
    // would ask a reading that nobody compares any more (and, for a kept one, read "not kept" on his screen): so it is refused, loudly.
    function boundTo(reading) {
      const endedError = (asked) => new Error(`asked after its load ended: ${asked}`);
      const answer = (question, askServer) => (reading.isEnded ? Promise.reject(endedError(question)) : answerIn(reading, question, askServer));
      const bound = connectionThrough(connection, yearId, answer);
      bound.atOneMoment = (part) => part(bound);
      bound.photoAddresses = async (paths) => {
        if (reading.isEnded) {
          throw endedError('the address of a photo');
        }
        if (!reading.mayAsk && !paths.every(isAddressKnown)) {
          throw new Error('not kept: the address of a photo');
        }
        return addressesOf(paths);
      };
      return bound;
    }

    // A load that asks the server. A question of load() is answered by the reading that stands in `opening`, and every page object has a
    // connection of its own (makePage() in main.js; the read-ahead makes a page of its own for each page it reads): so no page is answered
    // by another, and none waits for another.
    // ! Two loads of the SAME page that ask run side by side (another choice of a report, another record, the comparison after drawing,
    // while the first answer waits at the server): the later questions of the older one are then answered and compared by the reading of
    // the newer one, or by none when the newer one ended first. Both ask the server, so no "not kept" comes of it; what is not closed is
    // that the older load's own reading does not compare those answers. It is closed when every load carries its own reading
    // (docs/database.md). A queue of such loads was tried and taken out: a newer choice waited for an older, slow answer.
    // What made the error "not kept" was a reading that may NOT ask standing here across a wait: runKept() below never does.
    async function runLoad(load, reading) {
      opening = reading;
      try {
        return await finish(reading, () => load(boundTo(reading)));
      } finally {
        if (opening === reading) {   // a newer load of the page may stand there by now
          opening = null;
        }
      }
    }

    // A load from what the phone knows waits for nobody: what he saw before is there at once, also while a load of this page that asks
    // (another record, another choice) waits for the server. It needs no answer of the server, so it runs to its end inside one turn of the
    // program, and for that turn alone the questions are its own; then `opening` is given back to the load that asks, which did not move
    // meanwhile.
    // → as finish(), or null: it did not end inside its turn (it waits for something else, e.g. a sheet for its reading before), so it is
    // not used, and the page is read as one that asks. reading: one that may not ask the server (knowing)
    async function runKept(load, reading) {
      await nextTurn();
      const asker = opening;
      opening = reading;
      const run = finish(reading, () => load(boundTo(reading)));
      const isEnded = await endsInThisTurn(run);
      if (opening === reading) {   // as in runLoad(): what stands there by now is not this load's to take away
        opening = asker;
      }
      if (!isEnded) {
        run.catch(() => {});   // nobody waits for it any more
        return null;
      }
      return run;
    }

    function runWork(work) {
      const reading = asking(isAny);
      const through = connectionThrough(connection, yearId, (question, askServer) => answerIn(reading, question, askServer));
      through.atOneMoment = (part) => part(through);   // a part of this reading, which is looked at as a whole
      return finish(reading, () => work(through));
    }

    // What the phone knows, without asking the server: what was read last anywhere in the program, or else what stood in this page when he left it.
    // → { result, used, since: when it was last known to be true, if that is known }, or null: something is missing, or they don't belong together
    const isWhole = (run) => run !== null && run.failure === undefined && areTogether(run.used);

    async function findKept(load) {
      const kept = await runKept(load, knowing((question) => find(question, isSinceHisSave)));
      if (isWhole(kept)) {
        return kept;
      }
      const isGoodStill = shown !== null && shown.step > savedAtStep && shown.timesForgotten === timesForgotten && isYoung(shown.readAt, MAX_AGE_MS, now());
      if (kept === null || !isGoodStill) {
        return null;
      }
      const { used, readAt } = shown;
      const before = await runKept(load, knowing((question) => used.get(question)?.answer));
      return isWhole(before) ? { ...before, since: readAt } : null;
    }

    // What pages.js gets of what was read: { take(): puts it into the page, isOther(): does the server tell something else now?,
    //   readAt(): when it was last known to be true }
    function readingOf({ used, result: put, since }) {
      const oldest = (name, latest) => Math.min(latest, ...[...used.values()].map(({ answer }) => answer[name]));
      const its = {
        used, step: oldest('step', steps), timesForgotten: oldest('timesForgotten', timesForgotten), readAt: since ?? oldest('askedAt', now()),
        said: momentOf(used),   // what a save from the page says, once this stands in it
      };

      async function isOtherNow() {
        const [askedAt, step] = [now(), nextStep()];
        const isChanged = await isOther(used);
        if (!isChanged) {
          Object.assign(its, { readAt: askedAt, step });
          saidMoments.compared(its, momentOf(used));
        }
        return isChanged;
      }

      function take() {
        saidMoments.taken(connection, its, shown);
        shown = its;
        put?.();
      }
      return { take, isOther: isOtherNow, readAt: () => its.readAt };
    }

    // One answer alone always belongs together: then nobody waits until the server was asked again.
    const readWhole = (load) => untilTrue(() => runLoad(load, asking(isSinceHisSave)), { isEnough: areTogether });

    async function readMore(work) {
      const { result, used } = await whileHere(() => untilTrue(() => runWork(work)));
      used.forEach((one, question) => shown.used.set(question, one));
      return result;
    }

    const readWindow = async (work) => (await whileHere(() => untilTrue(() => runWork(work), { onChange: onOld }))).result;

    // While only what is known may be used, a photo whose address has to be asked for is missing too.
    async function photosOfPage(paths) {
      if (opening !== null && !opening.mayAsk && !paths.every(isAddressKnown)) {
        throw new Error('not kept: the address of a photo');
      }
      return opening === null ? whileHere(() => addressesOf(paths)) : addressesOf(paths);
    }

    const pageConnection = {
      ...connectionThrough(connection, yearId, answerTo),
      photoAddresses: photosOfPage,
      read:      async (load) => readingOf(await findKept(load) ?? await readWhole(load)),
      // ! Not asking(isAny): while this one stands in `opening`, a question of the page that was opened after his save is answered by it
      // too (runLoad), and that page may take nothing that was asked before his save. When he saved nothing since, the two rules are one.
      readTrue:  async (load) => readingOf(await untilTrue(() => runLoad(load, asking(isSinceHisSave)))),
      // inside load() it is a part of what the page reads
      atOneMoment: async (work) => (opening === null ? readWindow(work) : work(pageConnection)),
      readMore,
      // Reads a page that he has not opened yet, so that it is there when he does.
      readAhead: async (load) => { await isOther((await runLoad(load, asking(isStillTrue))).used); },
    };
    return pageConnection;
  }

  return { connectionFor, forget, learnMoment, momentQuestion, hold: saidMoments.hold, release: saidMoments.release };
}

// ════════════════════════════ END OF FILE ════════════════════════════
