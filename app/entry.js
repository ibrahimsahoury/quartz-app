// ══════════════════════════════════════════════════════════════════════
//  📄 app/entry.js — the open login page (shell/index.html): the look of the app, signing in, then downloading the program and opening it.
//  Whoever is signed in already passes through it to the program: with the newest version when it comes in seconds, else with the one on his phone.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. OPENING THE PROGRAM
//    2. THE LOOK OF THE APP
//    3. START
// ══════════════════════════════════════════════════════════════════════
import { ActionError } from './data/connection.js';
import { handOver } from './data/hand-over.js';
import { keepLook, keptLook, lookFile, mayShow } from './data/look.js';
import { phoneMemory } from './data/phone-memory.js';
import { HOME, isTakenAway, keepVersion, keptVersion, PROGRAM_PAGE, takeProgramAway } from './data/program.js';
import { newestVersion } from './data/program-download.js';
import { connectThisPhone } from './data/this-phone.js';
import { loginPage, setupPage, stoppedPage } from './screens/login.js';
import { leaveOwnEntry } from './ui/address.js';
import { showBrand } from './ui/brand.js';
import { isInstalled, prepareInstalling } from './ui/install.js';
import { createPages } from './ui/pages.js';
import { loadingBox } from './ui/parts.js';
import { listenToTyping } from './ui/typing.js';
import { explain } from './ui/windows.js';

// ──────────────────────────────────────────────────────────────────────
//  1. OPENING THE PROGRAM
// ──────────────────────────────────────────────────────────────────────
// Where the internet is weak, the version on the phone opens after this time: so long he waits for the answer who he is and which version is the
// newest, and so long for what that one has new. ! What came of it until then stays, and the program goes on bringing it (screens/new-version.js).
const LONGEST_FOR_ANSWER_MS = 6000;
const LONGEST_FOR_FILES_MS  = 4000;
const LONGEST_FOR_WORKER_MS = 20_000;   // for the service worker of a new phone, once the program is there: then he may try again
const LOADS_AT_ONCE = 8;   // so many come soonest: each keeps the store busy for about half a second before its first byte

let isSignedIn = false;
let isLookSettled = false;
const view = document.getElementById('view');

const app = {
  connection: connectThisPhone(),
  pages: null,
  // after signing in
  open: async () => {
    isSignedIn = true;
    app.pages.refresh();
  },
};

const progressLine = () => view.querySelector('[role="status"] p');

// part: how much is done, from 0 to 1
function showProgress(part) {
  if (progressLine() === null) {
    view.innerHTML = loadingBox.text;   // he pressed «إعادة المحاولة»: what failed still stands there (ui/pages.js)
  }
  progressLine().textContent = `جارٍ تنزيل البرنامج… ${Math.round(part * 100)}%`;
}

// → the newest version, or null when his session is over or the owner stopped him. its: the mark of the session that the answer is about
// ! Both questions go at once: every trip to the server is a tenth of a second that he waits, at each opening.
async function askForVersion(its) {
  const askedAt = Date.now();
  const askingVersion = newestVersion(app.connection);
  askingVersion.catch(() => {});   // told below; nobody hears of it when he may not come in
  const told = await app.connection.readAccountNow();
  if (told.account === null) {
    return null;
  }
  handOver(told, askedAt, its);
  return askingVersion;
}

// Ends with the work, or with an error after so long
const within = (longestMs, work) => Promise.race([work, new Promise((_resolve, reject) => {
  setTimeout(() => reject(new ActionError('الإنترنت ضعيف. حاول مرة أخرى.', true)), longestMs);
})]);

// The database doesn't let him in any more. When the owner stopped the program for everybody, it goes from this phone too.
// its: the mark of the session that was found over (data/session.js). ! Another window of this phone may have begun one meanwhile: that one
// stays, with the program and the work on the phone, and this window opens the program in it.
async function sendHimOut(its) {
  const isStopped = await app.connection.isProgramStopped();
  if (isStopped && !app.connection.keepsOtherSession(its)) {
    await takeProgramAway();
  }
  await app.connection.logOut(its);
  isSignedIn = app.connection.isSignedIn();
  app.pages.refresh();
}

const TOLD_KEY  = 'quartz.no-room-told';        // the version that he was told about
const ASKED_KEY = 'quartz.page-after-update';   // there when he pressed «تحديث» himself: app/screens/new-version.js
const hasAskedForIt = () => sessionStorage.getItem(ASKED_KEY) !== null;

// A full phone: each opening tries again, and the version that is there opens. He reads why once for every new version, and whenever he asked
// for it himself.
async function tellNoRoom(version) {
  const wasTold = phoneMemory.getItem(TOLD_KEY) === version.pack;
  if (wasTold && !hasAskedForIt()) {
    return;
  }
  phoneMemory.setItem(TOLD_KEY, version.pack);
  await explain({
    title: 'لم يُحفظ التحديث',
    text: 'مساحة التخزين في هذا الجهاز ممتلئة. يستمر البرنامج في العمل كما كان. احذف من الجهاز ما لا تحتاجه، ثم افتح البرنامج من جديد ليُحفظ التحديث.',
  });
}

const NO_WORKER_TEXT     = 'لم يكتمل تجهيز البرنامج على هذا الجهاز. تأكد من الإنترنت، ثم حاول مرة أخرى.';
const WRONG_BROWSER_TEXT = 'لا يستطيع هذا المتصفح فتح البرنامج. افتح الرابط نفسه في متصفح Safari أو Chrome.';

// The service worker gives the program its files from the phone (shell/service-worker.js). → a promise: one is at work, this one or the one that
// the phone had before. It fails only on a new phone, e.g. while the host is in trouble; his next try asks for it once more.
// ! Only a page that stays asks for it. When the page goes away while it is being installed, Safari's engine may forget to tell it so: it is never
// ready then, and the first opening on a new phone stood still for ever.
async function startServiceWorker() {
  try {
    await navigator.serviceWorker.register(`${HOME}service-worker.js`);
  } catch (error) {
    console.error(error);   // each browser has words of its own for what went wrong
    if (await navigator.serviceWorker.getRegistration() === undefined) {
      throw new ActionError(NO_WORKER_TEXT, true);
    }
  }
  await navigator.serviceWorker.ready;
}

// A page that is only «جارٍ التحميل…»: when its work ends, the program opens in its place.
const openingPage = {
  load: async () => {
    const serving = startServiceWorker();
    serving.catch(() => {});   // told below, where it is waited for
    const kept = await keptVersion();
    const its = app.connection.sessionMark();   // the answer who is signed in is about this session of the phone
    let version;
    try {
      version = await (kept === null ? askForVersion(its) : within(LONGEST_FOR_ANSWER_MS, askForVersion(its)));
      if (version === null) {
        await sendHimOut(its);
        return;
      }
      const bringing = keepVersion(app.connection, version, kept, { atOnce: LOADS_AT_ONCE, onProgress: showProgress });
      await (kept === null || hasAskedForIt() ? bringing : within(LONGEST_FOR_FILES_MS, bringing));
    } catch (error) {
      if (app.connection.isOtherIn()) {   // ! another employee signed in from another window meanwhile: it opens anew for that one, nobody typed here
        await leaveOwnEntry();
        location.reload();
        await new Promise(() => {});
      }
      // no internet, trouble in the store, or a full phone: the version on the phone is whole and opens, also one that another window brought
      // meanwhile
      const canOpenWithout = error instanceof ActionError && await keptVersion() !== null;
      if (!canOpenWithout) {
        throw error;
      }
      if (error.reason === 'no_room') {
        await tellNoRoom(version);
      }
    }
    await within(LONGEST_FOR_WORKER_MS, serving);
    await leaveOwnEntry();                 // the program takes the place of the entry that this page was opened on (ui/address.js)
    location.replace(PROGRAM_PAGE);
    await new Promise(() => {});   // nothing more to draw here
  },
  render: () => '',
  actions: {},
};

// ──────────────────────────────────────────────────────────────────────
//  2. THE LOOK OF THE APP
// ──────────────────────────────────────────────────────────────────────
// Everybody gets the same link. A phone installs the name and the picture that the page itself carries, so each look has a page of its own
// (tools/build.js), and a new phone is sent to one of them by chance before its login page shows.

// The look of this page; null on the page of the link
const lookOfPage = document.documentElement.dataset.look ?? null;

// Google and others open the page by themselves, and run it: a look for each of their visits would use up the fifteen in a few days.
// They say so: no browser of a person has these words in its name. e.g. «… (compatible; Google-Read-Aloud; +https://support.google.com/…)».
// externalhit: whoever draws the picture of a link in a message
const ROBOT_WORDS = ['compatible;', 'http', 'externalhit'];
const isRobot = () => ROBOT_WORDS.some((word) => navigator.userAgent.includes(word));

// → a look as app/data/look.js keeps it, or null: for a robot, and without internet, when nobody can tell.
// ! The page's own address decides nothing in a browser: whoever is sent the owner's address gets a look by chance too.
async function findLook() {
  const kept = keptLook();
  if (isInstalled() && lookOfPage !== null) {
    // an icon keeps the look that it was made with
    return { look: lookOfPage, heldUntil: kept?.look === lookOfPage ? kept.heldUntil : null, isHis: kept?.isHis };
  }
  if (kept !== null && mayShow(kept)) {
    return kept;
  }
  if (isRobot()) {
    return null;
  }
  try {
    return await app.connection.offerLook();
  } catch (error) {
    if (error instanceof ActionError) {
      return null;
    }
    throw error;
  }
}

// «جارٍ التحميل…» too: the first page on a phone where nobody is signed in.
const lookPage = {
  load: async () => {
    if (!('serviceWorker' in navigator)) {   // e.g. the browser inside another app of an iPhone: he reads it before he signs in there
      throw new ActionError(WRONG_BROWSER_TEXT);
    }
    const found = await findLook();
    if (found !== null) {
      await keepLook(found);
    }
    const look = found?.look ?? null;
    if (look !== lookOfPage) {
      const rightPage = look === null ? HOME : lookFile(look);   // the page of the link has no name, so nothing wrong is installed from it
      await leaveOwnEntry();   // after a reload on the program's own entry (ui/address.js)
      location.replace(`${rightPage}${location.hash}`);
      await new Promise(() => {});   // nothing more to draw here
    }
    startServiceWorker().catch(() => {});   // the first try: whoever has signed in asks for it again, and reads why it doesn't come
    if (look !== null) {
      showBrand(look);
    }
    isLookSettled = true;
    app.pages.refresh();
  },
  render: () => '',
  actions: {},
};

// ──────────────────────────────────────────────────────────────────────
//  3. START
// ──────────────────────────────────────────────────────────────────────
const signedOutPages = { login: loginPage(app), setup: setupPage(app), stopped: stoppedPage(app) };

function signedOutName(address) {
  if (address.startsWith('setup')) {
    return 'setup';
  }
  return isTakenAway() && address !== 'login' ? 'stopped' : 'login';   // #login: the owner signs in where the program was taken away
}

function findPage(address) {
  if (isSignedIn) {
    return { name: 'opening', page: openingPage };
  }
  if (!isLookSettled) {
    return { name: 'look', page: lookPage };
  }
  const name = signedOutName(address);
  return { name, page: signedOutPages[name] };
}

async function start() {
  prepareInstalling();
  listenToTyping(document);
  app.pages = createPages({ view, findPage, beforeShowing: async () => {}, onShown: () => {} });
  isSignedIn = app.connection.isSignedIn();
  await app.pages.refresh();
}

start();

// ════════════════════════════ END OF FILE ════════════════════════════
