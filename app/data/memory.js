// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/memory.js — what the pages read before, kept while the program is open; and is all that a page shows true together?
//
//  A page puts its numbers together from several answers, and somebody may save between two of them: an account of 100 beside a statement
//  of 80. So each answer is kept with the moment that the server told before it was asked (connection.readMoment): for as long as the server
//  tells the same moment nobody saved anything, and the answer is true. When it tells another one, the answers are asked for again.
//
//  ! What a page gets always belongs together: load() only reads, and answers with a function that puts what it read into the page. That one is
//  called when it is known that all of it was true at one moment, and never before. It answers false when the page keeps what stands in it.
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
import { createPhotoAddresses } from './photo-addresses.js';
import { questionOf, READING } from './questions.js';
import { createSaidMoments, momentOf } from './said-moment.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THE ANSWERS
// ──────────────────────────────────────────────────────────────────────
const MAX_AGE_MS       = 60 * 60 * 1000;     // what is older is read anew before it is shown
const MAX_LETTERS      = 20 * 1000 * 1000;   // of all answers together: then the one that was used longest ago goes
const MOST_TRIES       = 5;

// The same limit for what stands on an open page, and for a file, while the server can't be asked. readAt: of a reading (readingOf)
export const isTooOld = (readAt) => !isYoung(readAt, MAX_AGE_MS);

// A load reads through the connection that it is handed (boundTo). What it asked through the page's own connection instead would be compared
// by nobody, and the page would never be kept whole: nothing on the screen tells that. So these are counted, for the whole program: the
// questions that came through a page's own connection while a load of that page ran.
// ! What he presses while a load runs is asked so too, and rightly. Only a check that opens pages and presses nothing asks for 0.
let besideLoads = 0;
export const askedBesideLoads = () => besideLoads;

// connection: the program's · onSaved(): called after every save · now: the phone's clock ·
// onOld(refusal, isHere): what he sees on the page may be old, because the server refused a save (refusal: that refusal · isHere: he still
// stands on the page that sent it), or a window read something else than what was kept ·
// rememberPlace(): → a function, is he still on the page where he was then? (ui/pages.js)
export function createMemory({ connection: programConnection, onSaved = () => {}, onOld = () => {}, rememberPlace = () => () => true, now = Date.now }) {
  // question → { text, askedAt, step, timesForgotten: when it was asked, moment: the one known then,
  //              trueAt: the moments at which this text was surely true }
  const answers = new Map();          // the one used last at the end
  const onTheirWay = new Map();       // question → { step, moment, answering: the promise of its answer }
  const photos = createPhotoAddresses({ connection: programConnection, now });   // the addresses of photos, kept while they work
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

  // Somebody else signs in, or his permissions changed.
  function forget() {
    timesForgotten += 1;
    answers.clear();
    onTheirWay.clear();
    photos.forget();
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
  // A refusal is told to the pages together with whether he still stands on the page that sent it: a slow answer may find another one.
  function saving(save) {
    return async (...values) => {
      savedAtStep = nextStep();
      const isStillThere = rememberPlace();
      try {
        return await save(...values);
      } catch (error) {
        if (!error.isOffline) {
          onOld(error, isStillThere());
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
  // runAction(name, values, moment): moment is of the thing itself when it keeps one (a delivery kept on the phone says the moment of the
  // list that it was counted on, delivery-outbox.js); without one a save says what stands in the page.
  function connectionThrough(connection, yearId, answerTo) {
    const send = (save, ownMoment) => saidMoments.sendThrough(connection, save, ownMoment);   // save(the moment that it says)
    const saveAction = saving((name, values, moment) => send((said) => connection.runAction(name, values, said), moment));
    return {
      ...connection,
      readRows:   (source, options) => answerTo(questionOf(yearId, source, options), () => connection.readRows(source, options)),
      readRowsOf: (source, column, ids, options) =>
        answerTo(questionOf(yearId, source, options, column, ids), () => connection.readRowsOf(source, column, ids, options)),
      readYear:   () => answerTo(JSON.stringify([yearId, 'year']), connection.readYear),
      photoAddresses: photos.addressesOf,
      saveRow:    saving((table, row) => send((said) => connection.saveRow(table, row, said))),
      deleteRow:  saving((table, record) => send((said) => connection.deleteRow(table, record, said))),
      runAction: (name, values, moment) => (READING.includes(name)
        ? answerTo(JSON.stringify([yearId, name, values]), () => connection.runAction(name, values))
        : saveAction(name, values, moment)),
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
    let shown = null;     // what stands in the page: { used, as in a reading, readAt: when it was last known to be true, step, timesForgotten }
    let loadsRunning = 0;   // the loads of this page that run now

    // What he pressed for, read outside of load(). → what read() gives, but only while he is still on this page
    const whileHere = (read) => whileWanted(rememberPlace(), read);

    // What comes through the page's own connection is read outside of every reading (a button, a retry, the load of a page that reads
    // by itself: isReadAnew in page-list.js): nobody compares it. ! While a load of this page runs it is counted (askedBesideLoads):
    // the load itself may have asked it. → what whileHere() gives
    function plainly(read) {
      if (loadsRunning > 0) {
        besideLoads += 1;
      }
      return whileHere(read);
    }

    const answerTo = (question, askServer) => plainly(async () => JSON.parse((await ask(question, askServer)).text));

    // The connection that a load is given: what it asks through it is answered, and compared, by that load's own reading, and by no other.
    // It says whether that load may ask the server (mayAsk): one that may not reads what the phone keeps, and waits for no answer.
    // ! It must not outlive its load: what a button or a window asks later goes through the page's connection. A screen that kept this one
    // would ask a reading that nobody compares any more (and, for a kept one, read "not kept" on his screen): so it is refused, loudly.
    function boundTo(reading) {
      const endedError = (asked) => new Error(`asked after its load ended: ${asked}`);
      const answer = (question, askServer) => (reading.isEnded ? Promise.reject(endedError(question)) : answerIn(reading, question, askServer));
      const bound = connectionThrough(connection, yearId, answer);
      bound.mayAsk = reading.mayAsk;
      bound.atOneMoment = (part) => part(bound);
      bound.photoAddresses = async (paths) => {
        if (reading.isEnded) {
          throw endedError('the address of a photo');
        }
        if (!reading.mayAsk && !paths.every(photos.isKnown)) {
          throw new Error('not kept: the address of a photo');
        }
        return photos.addressesOf(paths);
      };
      return bound;
    }

    // Runs a load: every question of it is answered, and compared, by its own reading (boundTo). So the loads of a page run side by side
    // (another choice of a report, another record, the comparison after drawing, while the first answer waits at the server): none is
    // answered by another, and here none waits for another. One whose reading may not ask the server (knowing) asks nobody.
    // ! A page may still run those of its own loads that ask one after the other: the four sheets do (screens/sheet-page.js, readInTurn).
    //   There a load that asks waits behind an older one that asks, until its answer comes or the silent server is given up
    //   (patient-fetch.js). A knowing load waits for nobody there either: the sheet runs it at once, out of turn (loadKept).
    // → as finish()
    async function runLoad(load, reading) {
      loadsRunning += 1;
      try {
        return await finish(reading, () => load(boundTo(reading)));
      } finally {
        loadsRunning -= 1;
      }
    }

    function runWork(work) {
      const reading = asking(isAny);
      const through = connectionThrough(connection, yearId, (question, askServer) => answerIn(reading, question, askServer));
      through.atOneMoment = (part) => part(through);   // a part of this reading, which is looked at as a whole
      return finish(reading, () => work(through));
    }

    // What the phone knows, without asking the server: what was read last anywhere in the program, or else what stood in this page when he left it.
    // → { result, used, since: when it was last known to be true, if that is known }, or null: something is missing, or they don't belong together
    const isWhole = (run) => run.failure === undefined && areTogether(run.used);

    async function findKept(load) {
      const kept = await runLoad(load, knowing((question) => find(question, isSinceHisSave)));
      if (isWhole(kept)) {
        return kept;
      }
      const isGoodStill = shown !== null && shown.step > savedAtStep && shown.timesForgotten === timesForgotten && isYoung(shown.readAt, MAX_AGE_MS, now());
      if (!isGoodStill) {
        return null;
      }
      const { used, readAt } = shown;
      const before = await runLoad(load, knowing((question) => used.get(question)?.answer));
      return isWhole(before) ? { ...before, since: readAt } : null;
    }

    // What pages.js gets of what was read: { take(): puts it into the page, unless the page keeps what stands in it,
    //   isOther(): does the server tell something else now than what stands there?, readAt(): when that was last known to be true,
    //   isFromBeforeRestore(): would the database refuse every save from it? (said-moment.js) }
    function readingOf({ used, result: put, since }) {
      const oldest = (name, latest) => Math.min(latest, ...[...used.values()].map(({ answer }) => answer[name]));
      let its = {
        used, step: oldest('step', steps), timesForgotten: oldest('timesForgotten', timesForgotten), readAt: since ?? oldest('askedAt', now()),
        said: momentOf(used),   // what a save from the page says, once this stands in it
      };

      async function compareNow() {
        const [askedAt, step] = [now(), nextStep()];
        const isChanged = await isOther(its.used);
        if (!isChanged) {
          Object.assign(its, { readAt: askedAt, step });
          saidMoments.compared(its, momentOf(its.used));
        }
        return isChanged;
      }

      // `comparing`: the comparison that is on its way. A save that the database would refuse again waits for it (said-moment.js).
      function isOtherNow() {
        const comparing = compareNow();
        const ended = () => { its.comparing = its.comparing === comparing ? undefined : its.comparing; };
        its.comparing = comparing;
        comparing.then(ended, ended);
        return comparing;
      }

      // ! What stands in the page and the questions it was made of change together, or not at all. A page that keeps what stands in it
      //   (put() → false, e.g. loadKept in screens/sheet-page.js) keeps those questions too, with what readMore added to them, and this
      //   reading speaks of them from then on: else the cards that came meanwhile would be compared by nobody.
      function take() {
        if (put?.() === false) {
          its = shown;
          return;
        }
        saidMoments.taken(connection, its, shown);
        shown = its;
      }
      return { take, isOther: isOtherNow, readAt: () => its.readAt, isFromBeforeRestore: () => saidMoments.isFromBeforeRestore(its) };
    }

    // One answer alone always belongs together: then nobody waits until the server was asked again.
    const readWhole = (load) => untilTrue(() => runLoad(load, asking(isSinceHisSave)), { isEnough: areTogether });

    async function readMore(work) {
      const { result, used } = await whileHere(() => untilTrue(() => runWork(work)));
      used.forEach((one, question) => shown.used.set(question, one));
      return result;
    }

    const readWindow = async (work) => (await whileHere(() => untilTrue(() => runWork(work), { onChange: onOld }))).result;

    const pageConnection = {
      ...connectionThrough(connection, yearId, answerTo),
      photoAddresses: (paths) => plainly(() => photos.addressesOf(paths)),
      read:      async (load) => readingOf(await findKept(load) ?? await readWhole(load)),
      // ! Not asking(isAny): after his save the page may take nothing that was asked before it. When he saved nothing since, the two
      // rules are one.
      readTrue:  async (load) => readingOf(await untilTrue(() => runLoad(load, asking(isSinceHisSave)))),
      atOneMoment: readWindow,   // a window or a file; a part of what a load reads goes through the load's own connection (boundTo)
      readMore,
      // Reads a page that he has not opened yet, so that it is there when he does.
      readAhead: async (load) => { await isOther((await runLoad(load, asking(isStillTrue))).used); },
    };
    return pageConnection;
  }

  return {
    connectionFor, forget, learnMoment, momentQuestion, freshPhotoAddress: photos.freshAddress, hold: saidMoments.hold, release: saidMoments.release,
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
