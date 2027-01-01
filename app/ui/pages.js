// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/pages.js — opens pages by their address (#customers), and keeps what stands on them true. Taps: ui/taps.js ·
//  the program's own moves to another address: ui/page-moves.js · what is kept about the page that stands there: ui/opened-page.js
//
//  A page is an object:
//    load(recordId) reads what it needs from the database, and → a function that puts it into the page; #edit-order/5 gives it '5' (optional).
//                   ! It changes nothing in the page by itself: that function is called when all that was read is known to belong together.
//                   It answers false when the page keeps what stands in it, because that is newer (optional).
//    render()       → html`…`
//    onShown(view)  after it is on the screen (optional)
//    onOpen()       he comes from another page: called before load() (optional)
//    showAccount()  what stands in his account is not as before, e.g. the program was stopped for everybody: called by main.js (optional)
//    hasPeriods     true when «اليوم», «شهر»… are chosen on it: over midnight it is read again before it is drawn (optional, not for a form)
//    actions        {name: (element) => …} for data-act buttons, data-input boxes and data-submit forms
//
//  A page that was read before is drawn at once from the memory (data/memory.js), and again when the server answers something else.
//  ! What stands on the screen was always true at one moment, all of it. While the page is read anew it stays as it was, and a tap on it waits.
//  Only what changes nothing but the screen doesn't: tabs, chips and tiles that are pressed or not (aria-pressed), and + and − beside a box.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. SMALL PARTS
//    2. THE PAGES
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from '../data/age.js';
import { isTooOld } from '../data/answers.js';
import { ActionError, BEFORE_RESTORE, canNotTellNow, NO_INTERNET_TEXT, tellFailure, TOO_OLD_TEXT } from '../data/errors.js';
import { followAddress } from './address.js';
import { rememberHeights } from './card-heights.js';
import { drawAnew } from './drawn-anew.js';
import { watchFinger } from './finger.js';
import { html } from './html.js';
import { wholeText } from './long-table.js';
import { isFromBeforeRestore, openedPageAt } from './opened-page.js';
import { createMoves } from './page-moves.js';
import { failureBox, loadingBox, oldPageLine } from './parts.js';
import { rememberPressed } from './pressed.js';
import { listenToTaps } from './taps.js';
import { todayText } from './text.js';
import { closeAllWindows, explain, isWindowOpen, untilWindowsClose } from './windows.js';
import { watchWriting } from './writing.js';

// ──────────────────────────────────────────────────────────────────────
//  1. SMALL PARTS
// ──────────────────────────────────────────────────────────────────────
const LOOK_AGAIN_MS = 50;      // how often it is looked at whether he still writes, or has a window open. ! His tap may wait for that (untilSure)
// After how long is a page that stands there compared with the server again: while it stays open, and when he comes back to the program
const COMPARE_OPEN_MS = 5 * 60 * 1000;
const COMPARE_BACK_MS = 30 * 1000;
const REFUSED_TITLE = 'لم يتم الإجراء';   // over a refusal that the page tells itself, as ui/taps.js writes it

// → a promise that ends after everything that the answer of this turn started has run, e.g. the screen's own telling of a refusal
const afterThisTurn = () => new Promise((resolve) => { setTimeout(resolve); });

// ──────────────────────────────────────────────────────────────────────
//  2. THE PAGES
// ──────────────────────────────────────────────────────────────────────
// findPage(name) → {name, page, connection, isForm, isTyped} for the part of the address before '/': it may answer with another page than the one
//   asked for (e.g. the login page). connection: of data/memory.js, when the page is read with it. isForm: work begins on it, so it is drawn
//   only when all of it is true. isTyped: what he types stands on the page itself, so it is not drawn anew under his hands.
// beforeShowing(): checked while the page loads; it throws when the page may not be shown any more. → true when what he may do is not as before
export function createPages({ view, findPage, beforeShowing, onShown }) {
  const untilTapEnds = watchFinger();   // ! before everything that is drawn by itself: his tap would fall on nothing
  const isWriting = watchWriting(view);
  let shownName = '';
  let waitingTaps = 0;
  let waitingPapers = 0;   // files that are made when the page was compared with the server
  let drawnVisit = null;   // the visit of the page that was drawn last
  let drawings = 0;        // how many times something was drawn here
  // The page that stands here, another one with every page shown, so a slow answer never lands on a newer page: {
  //   address, page, connection, load(): of the page, with its record and its day,
  //   isCompared: may it be drawn anew when the server tells something else? not where he types, nor a page that reads by itself,
  //   isTyped: he types on the page itself (page-list.js), opensAgain: it is being opened again after a refusal (openTypedAgain),
  //   reading: what stands in it, of data/memory.js, or null until the first answer came, day: on which that was asked for,
  //   failure: why it can't be drawn, or null, old: null, or while the server can't tell { error: why, readAt: when it was read },
  //   doubts: how many works still have to tell whether what stands there is true, settled: the promise that they told it,
  //   isAfterHisSave: he saved something himself, and what stands there is still from before that,
  //   visit: the same object as long as he stays on this page }
  let opened = null;

  // Its «اليوم» is yesterday by now. ! It is read again before it is drawn: the numbers of one day never stand under the date of another.
  const isOfAnotherDay = (one) => one.page.hasPeriods === true && one.day !== todayText();

  // ── 2.1 Drawing ───────────────────────────────────────────────────────
  function draw() {
    const topLine = opened.old !== null && oldPageLine(opened.old);
    const content = html`<div class="wrap" data-route="${shownName}">${topLine}${pages.current.render()}</div>`.text;
    const heights = rememberHeights(view);
    drawAnew(view, content, opened.visit === drawnVisit);
    drawnVisit = opened.visit;
    drawings += 1;
    heights.giveBack();
    pages.current.onShown?.(view);
  }

  // What was read is what stands in the page from now on. It is drawn in the same moment.
  function putInPlace(one, reading) {
    Object.assign(one, { reading, failure: null, old: null, isAfterHisSave: false });
    reading.take();
  }

  // Draws what the server answered just now. When he may not open the page any more, another one stands at this address.
  function drawAnswered(one) {
    const [name] = one.address.split('/');
    if (findPage(name).name === shownName) {
      draw();
    } else {
      pages.refresh();
    }
  }

  function showFailure(error, one) {
    tellFailure(error, (text) => {
      if (opened === one) {
        view.innerHTML = failureBox(text).text;
        drawings += 1;
      }
    });
  }

  // He has a window open, or writes in a box of the page: drawing it anew now would disturb him, unless he waits for that himself.
  const isBusy = () => waitingPapers === 0 && (isWindowOpen() || (waitingTaps === 0 && isWriting()));
  const isLeftAlone = () => document.hidden || opened === null || opened.doubts > 0 || isBusy();   // or nobody looks, or it is being read

  // ! It ends together with his window: what he sees then is corrected at once, before he presses on it.
  async function untilFree(one) {
    while (opened === one && isBusy()) {
      await untilWindowsClose(LOOK_AGAIN_MS);
    }
  }

  // ── 2.2 Is it true? ───────────────────────────────────────────────────
  // A thin line over what stands there, while the server is asked (app.css).
  const showAsking = (isAsking) => view.classList.toggle('asking', isAsking);

  // While work() runs nobody knows whether what stands on the page is true.
  async function inDoubt(one, work) {
    one.doubts += 1;
    try {
      await work();
    } finally {
      one.doubts -= 1;
    }
  }

  // What the page shows at this moment, without the line over it. ! Not what was drawn last: his tick changes the page without a drawing.
  // '': nothing was read for this address yet, so what stands there is not its own.
  const wholePage = () => (opened.reading === null ? '' : wholeText(pages.current.render()));

  // ! What stands on the page may be old, or be read anew right now: a tap on it waits until that is known. → a function that finds what to act
  // on then, or null: the page was drawn anew meanwhile, and shows something else there, so he looks at it first (ui/pressed.js).
  // ! On a page from before a restore his tap asks the server itself. Without an answer it opens nothing, and he reads why: a window that
  //   opens there shows what is known to be old, and its save would only be refused, a second time after a refusal.
  async function untilSure(element) {
    const { visit, isAfterHisSave: isBeforeHisSave } = opened;
    const drawing = drawings;
    const isOneRecord = openAddress().includes('/');
    const pressed = rememberPressed(element, view, { wholePage: isOneRecord ? wholePage : null, isBeforeHisSave });
    waitingTaps += 1;
    try {
      if (opened.doubts === 0) {
        compareAgain(opened);
      }
      while (opened.doubts > 0) {
        await opened.settled;
      }
    } finally {
      waitingTaps -= 1;
    }
    return () => {
      if (opened.visit !== visit) {   // ! he went to another page: it may have a button like this one, e.g. «إضافة»
        return null;
      }
      if (isFromBeforeRestore(opened) && opened.old !== null) {
        throw opened.old.error;
      }
      return drawings === drawing ? element : pressed.findAgain();
    };
  }

  // Tabs, chips, tiles, + and − only change what he sees: they never wait. Nor does the file of a sheet: it goes by what stood chosen at his press (note 434).
  const isSure = (element) => (!isFromBeforeRestore(opened) && (opened.doubts === 0 || element.matches('[data-act="saveFile"]')))
    || element.matches('[aria-pressed], .stepper button');

  // For the tabs and boxes of the page. ! As long as there is nothing to draw, e.g. its first answer is still on the way, it waits for that.
  function redraw() {
    if (opened.reading === null || opened.failure !== null) {
      return;
    }
    if (isOfAnotherDay(opened)) {
      pages.refresh();
    } else {
      draw();
    }
  }

  // Reads the page anew and draws it. What stands there stays as it is until then, also while he has a window open or writes in it.
  async function correct(one) {
    let isRead = false;
    while (opened === one && !isRead) {
      if (isBusy()) {
        showAsking(false);   // the server answered: now it waits for him
        await untilFree(one);
      }
      if (opened !== one) {
        return;
      }
      showAsking(true);
      const newer = await one.connection.readTrue(one.load);
      await untilTapEnds();
      if (opened === one && !isBusy()) {
        putInPlace(one, newer);
        isRead = !isOfAnotherDay(one);   // midnight may have come while it was read
      }
    }
    if (isRead) {
      drawAnswered(one);
    }
  }

  // old: as in `opened`. The line over the page comes, or goes.
  async function tellOld(one, old) {
    const isSameLine = old?.error.message === one.old?.error.message && old?.readAt === one.old?.readAt;
    one.old = old;
    if (isSameLine) {
      return;
    }
    await untilFree(one);
    await untilTapEnds();
    if (opened === one) {
      draw();
    }
  }

  // It went off the page while the server could not tell, or never came: it is read anew as soon as the server does.
  const isTakenOff = (one) => one.failure !== null && canNotTellNow(one.failure);

  // The server can't tell, as this error says. What stands there stays for an hour, under a line that says since when.
  async function standAlone(one, error) {
    if (!isTooOld(one.reading.readAt()) && !isOfAnotherDay(one)) {
      await tellOld(one, { error, readAt: one.reading.readAt() });
      return;
    }
    await untilFree(one);   // what he writes there stays until he has finished
    one.failure = error.message === NO_INTERNET_TEXT ? new ActionError(TOO_OLD_TEXT, true) : error;   // ! only then is it the internet
    showFailure(one.failure, one);
  }

  // Compares what stands on the page with the server; one that could not be read before is read now. allowing: beforeShowing()'s answer, or false ·
  // isJustRead: the server told all of it a moment ago, so only `allowing` is waited for
  async function compare(one, allowing, isJustRead = false) {
    showAsking(true);
    try {
      const isOther = one.reading === null || (await Promise.all([!isJustRead && one.reading.isOther(), allowing])).includes(true);
      if (isOther || isOfAnotherDay(one) || one.failure !== null) {
        await inDoubt(one, () => correct(one));
      }
      await tellOld(one, null);
    } catch (error) {
      const isNotCompared = canNotTellNow(error) && one.reading !== null;
      if (!isNotCompared) {
        one.failure = error;
        showFailure(error, one);
      } else if (one.failure === null || isTakenOff(one)) {   // ! else the server refused him this page before: that stands there still
        await standAlone(one, error);
      }
    } finally {
      if (opened === one) {
        showAsking(false);
      }
    }
  }

  // The same page once more, when what went on before has ended.
  async function compareAfter(before, one) {
    await before;
    if (opened === one) {
      await compare(one, false);
    }
  }

  // The same, and a tap waits for the answer.
  function compareAgain(one) {
    const { settled } = one;
    one.settled = inDoubt(one, () => compareAfter(settled, one));
    return one.settled;
  }

  // A page that he types on is compared by nobody, so its saves go on saying the moment at which it was opened. Once the database refused
  // one because a backup was restored or the data was cleared since then (QZ003), nothing of that page can be saved any more: it is opened
  // again in its place, as if he had left it and come back. A new form (an order, a voucher, a purchase) asks about the draft that it
  // kept, which holds what he typed as far as that form keeps it; a saved paper stands there as it is now.
  // ! Not before he has read why, in a window: the one in which the screen told him (a preview, «لم يتم الإجراء»), or else one of its own,
  //   because a refusal that stands in a line of the page would go away with the page.
  // ! While it is read he can't write on what still stands there (holdWhile): that would go away with it, under his fingers.
  async function openTypedAgain(one, refusal) {
    await afterThisTurn();   // the screen tells the refusal in its own way first
    if (opened === one && !isWindowOpen()) {
      await explain({ title: REFUSED_TITLE, text: refusal.message });
    }
    await untilFree(one);
    if (opened === one) {
      await pages.holdWhile(() => show(one.address));
    }
  }

  // Something tells that what stands on the page may be old, e.g. the server refused what he pressed. refusal: that refusal, when it was one ·
  // isHere: he still stands on the page that sent what was refused. ! A slow refusal may find him on another page: that one is not opened
  //   again for it, because nothing of it was refused, and what he typed on it would be gone.
  function lookAgain(refusal, isHere = true) {
    const one = opened;
    if (one.reading === null) {
      return;
    }
    if (one.isCompared) {
      compareAgain(one);
    } else if (one.isTyped && isHere && refusal?.reason === BEFORE_RESTORE && !one.opensAgain) {
      one.opensAgain = true;   // a second refusal, e.g. «حفظ» pressed again in the same window, starts nothing more
      one.settled = inDoubt(one, () => openTypedAgain(one, refusal));
    }
  }

  // For a file of what stands on the page: it is compared with the server first, and drawn anew when it changed, also behind an open window.
  // → { oldSince: null, or when it was read when there is no internet }, or null when he went to another page meanwhile
  async function makeSure() {
    const one = opened;
    waitingPapers += 1;
    try {
      await compareAgain(one);
    } finally {
      waitingPapers -= 1;
    }
    if (one.failure !== null) {
      throw one.failure;
    }
    if (one.old !== null && !one.old.error.isOffline) {   // e.g. others save all the time: he takes the file a moment later
      throw one.old.error;
    }
    return opened === one ? { oldSince: one.old?.readAt ?? null } : null;
  }

  // ── 2.3 Opening a page ────────────────────────────────────────────────
  // For a page that work begins on: all of it is true now, and read once more when what he may see is not as before.
  async function readForWork({ connection, load }, allowing) {
    const reading = await connection.readTrue(load, { isForm: true });
    return await allowing ? connection.readTrue(load, { isForm: true }) : reading;
  }

  // Reads the page and draws it. → { comparing }: whether what is drawn is still true comes later; when it is not, a tap waits for the newer one.
  async function open(one, isForm) {
    const allowing = beforeShowing();
    allowing.catch(() => {});   // told where it is waited for
    const reading = await (isForm ? readForWork(one, allowing) : one.connection.read(one.load));
    await (one.visit === drawnVisit && untilTapEnds());   // ! where another page stood, nothing under his finger is left to keep
    if (opened !== one) {
      return { comparing: undefined };
    }
    putInPlace(one, reading);
    if (isForm) {
      drawAnswered(one);
      return { comparing: undefined };
    }
    if (!isOfAnotherDay(one)) {
      draw();
    }
    return { comparing: compare(one, allowing, reading.isJustRead()) };
  }

  async function show(address, { isAfterHisSave = false } = {}) {
    const [name] = address.split('/');
    const found = findPage(name);
    const isAnotherPage = found.name !== shownName;
    const isThere = opened !== null && opened.page === found.page && opened.address === address;
    shownName = found.name;
    pages.current = found.page;
    showAsking(!isAnotherPage);   // what was there before stays until the answer comes
    onShown(shownName);
    if (isAnotherPage) {
      closeAllWindows();
      found.page.onOpen?.();
      view.innerHTML = found.page.load === undefined ? '' : loadingBox.text;   // '': a page that reads nothing is drawn in this very moment
      window.scrollTo({ top: 0, behavior: 'instant' });   // ! not before that: the browser would lay out the whole old page once more for it
    }
    const one = openedPageAt(address, found, isThere ? opened : undefined);
    one.isAfterHisSave ||= isAfterHisSave;   // until what was read after it stands there
    if (one.visit === null) {
      one.visit = {};
      view.inert = false;   // what was being sent from the page before this one doesn't hold this one
    }
    opened = one;
    let comparing;
    const drawing = inDoubt(one, async () => {
      try {
        ({ comparing } = await open(one, found.isForm));
      } catch (error) {
        Object.assign(one, { reading: null, failure: error });
        showFailure(error, one);
      }
    });
    one.settled = drawing.then(() => comparing);
    await drawing;
    if (opened === one && comparing === undefined) {
      showAsking(false);
    }
  }

  // For a work of a page that ends late, e.g. a save on a slow line. isHere(): does he still stand on the page that it began on? That one is
  // read anew. Another one is too, but ! not when he types on it (isTyped): nothing of it was saved, and what he typed there would be gone.
  // Then only his account is read, for what stands around the page. → a promise: the page was read
  async function showAnew(isHere, isAfterHisSave) {
    if (opened.isTyped && !isHere()) {
      beforeShowing().catch((error) => tellFailure(error, () => {}));   // whoever may not stay is told there, and it is asked again soon
      return;
    }
    await show(shownAddress(), { isAfterHisSave });
  }

  // A page stays open while others work, and over midnight: then it is read for the new day, and what was last known to be true longer ago
  // than this is compared again; without internet at every call, until the server answers. A page that could not be opened then comes by itself.
  // ! No tap waits for that, unless the page is from before a restore (isSure): he may have come back only to press something.
  function keepTrue(longestMs) {
    if (isLeftAlone()) {
      return;
    }
    if (opened.reading === null) {
      if (isTakenOff(opened)) {
        pages.refresh();
      }
      return;
    }
    if (isOfAnotherDay(opened)) {
      pages.refresh();
      return;
    }
    const wasNotCompared = opened.old !== null || isTakenOff(opened);
    const isOld = !isYoung(opened.reading.readAt(), longestMs);
    if (opened.isCompared && (wasNotCompared || isOld)) {
      opened.settled = compareAfter(opened.settled, opened);
    }
  }

  const comeBack = () => keepTrue(COMPARE_BACK_MS);

  const openAddress = () => location.hash.slice(1);
  // The address of the page that stands here. ! Not always the one in the address bar: under an open window that one may change from outside.
  const shownAddress = () => (opened === null ? openAddress() : opened.address);
  // The program's own moves to another address (ui/page-moves.js).
  const { goTo, goInstead } = createMoves({ show, shownAddress });

  const pages = {
    current: null,
    // He may go to another page while something works. → a function: is he still where he was now? Not when he left and came back.
    rememberPlace: () => {
      const visit = opened?.visit;   // no page yet: he is nowhere, and "still there" until one opens
      return () => opened?.visit === visit;
    },
    // While what he wrote on the page is being sent he can't change it there: that would not be saved, and go away without a word.
    // → what work() gives
    holdWhile: async (work) => {
      const isHere = pages.rememberPlace();
      view.inert = true;
      try {
        return await work();
      } finally {
        if (isHere()) {
          view.inert = false;
        }
      }
    },
    shownAddress,
    // Reads the page's data again and draws it.
    refresh: () => show(shownAddress()),
    // The same by itself, while he does something else: not when it would disturb him, nor when the page is being read already.
    refreshIfFree: () => !isLeftAlone() && pages.refresh(),
    // The same after something that he saved himself: what he presses meanwhile goes on, though the page changes (ui/pressed.js).
    // isHere: of rememberPlace(), from before it was sent. Without it the work belongs to no page, e.g. to the line under the top bar.
    showSaved: (isHere = () => false) => showAnew(isHere, true),
    // The pages as `page` has them (main.js): what its works read anew is itself.
    ofPage: (page) => {
      const isItself = () => pages.current === page;
      return { ...pages, refresh: () => showAnew(isItself, false), showSaved: (isHere = isItself) => showAnew(isHere, true) };
    },
    // The address changed from outside (a tab, the phone's back button): its page is shown (ui/address.js).
    follow: () => show(openAddress()),
    // Draws it again from what was read before.
    redraw,
    lookAgain,
    makeSure,
    // Called every few seconds (main.js).
    keepTrue: () => keepTrue(COMPARE_OPEN_MS),
    goTo,
    goInstead,
  };
  listenToTaps(view, pages, { isSure, untilSure });
  followAddress({ pages, shownAddress, openAddress });
  document.addEventListener('visibilitychange', comeBack);
  window.addEventListener('focus', comeBack);
  return pages;
}

// ════════════════════════════ END OF FILE ════════════════════════════
