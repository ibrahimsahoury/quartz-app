// ══════════════════════════════════════════════════════════════════════
//  📄 app/entry.js — the open login page (shell/index.html): the look of the app, signing in, then downloading the program and opening it.
//  Whoever is signed in already passes through it to the program, with the newest version when there is internet.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. OPENING THE PROGRAM
//    2. THE LOOK OF THE APP
//    3. START
// ══════════════════════════════════════════════════════════════════════
import { ActionError } from './data/connection.js';
import { isStillHeld, keepLook, keptLook, lookFile, OWNERS_OWN } from './data/look.js';
import { OWNER_LOOK } from './data/look-names.js';
import { HOME, isTakenAway, keepVersion, keptVersion, newestVersion, PROGRAM_PAGE, takeProgramAway } from './data/program.js';
import { connectThisPhone } from './data/this-phone.js';
import { loginPage, setupPage, stoppedPage } from './screens/login.js';
import { showBrand } from './ui/brand.js';
import { isInstalled, prepareInstalling } from './ui/install.js';
import { createPages } from './ui/pages.js';

// ──────────────────────────────────────────────────────────────────────
//  1. OPENING THE PROGRAM
// ──────────────────────────────────────────────────────────────────────
// Where the internet is weak, the version on the phone opens after this time.
const LONGEST_WAIT_MS = 6000;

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

// part: how much is done, from 0 to 1, or null when it is not known
function showProgress(part) {
  const percent = part === null ? '' : ` ${Math.round(part * 100)}%`;
  view.querySelector('[role="status"] p').textContent = `جارٍ تنزيل البرنامج…${percent}`;
}

// → the newest version, or null when his session is over or the owner stopped him
async function askForVersion() {
  const account = await app.connection.readAccount();
  return account === null ? null : newestVersion(app.connection);
}

const waitedLongEnough = () => new Promise((_resolve, reject) => {
  setTimeout(() => reject(new ActionError('الإنترنت ضعيف. حاول مرة أخرى.', true)), LONGEST_WAIT_MS);
});

// The database doesn't let him in any more. When the owner stopped the program for everybody, it goes from this phone too.
async function sendHimOut() {
  if (await app.connection.isProgramStopped()) {
    await takeProgramAway();
  }
  await app.connection.logOut();
  isSignedIn = false;
  app.pages.refresh();
}

// A page that is only «جارٍ التحميل…»: when its work ends, the program opens in its place.
const openingPage = {
  load: async () => {
    const kept = await keptVersion();
    try {
      const version = await (kept === null ? askForVersion() : Promise.race([askForVersion(), waitedLongEnough()]));
      if (version === null) {
        await sendHimOut();
        return;
      }
      await keepVersion(app.connection, version, showProgress);
    } catch (error) {
      // no internet, or trouble in the store: the version on the phone is whole and opens
      const canOpenWithout = kept !== null && error instanceof ActionError;
      if (!canOpenWithout) {
        throw error;
      }
    }
    await navigator.serviceWorker.ready;   // it gives the program its files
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

// → { look, heldUntil }, or null: without internet nobody can tell
async function findLook() {
  if (isInstalled()) {
    // an icon keeps its own. ! One that opens the page of the link on a phone that keeps none is from before the looks: the owner's
    return { look: lookOfPage ?? keptLook()?.look ?? OWNER_LOOK, heldUntil: null };
  }
  if (lookOfPage === OWNER_LOOK) {
    return OWNERS_OWN;   // his own address
  }
  const kept = keptLook();
  if (kept !== null && isStillHeld(kept)) {
    return kept;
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
    const found = await findLook();
    if (found !== null) {
      await keepLook(found);
      if (found.look !== lookOfPage) {
        location.replace(`${lookFile(found.look)}${location.hash}`);
        await new Promise(() => {});   // nothing more to draw here
      }
      showBrand(found.look);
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
  navigator.serviceWorker.register(`${HOME}service-worker.js`);
  app.pages = createPages({ view, findPage, beforeShowing: async () => {}, onShown: () => {} });
  isSignedIn = app.connection.isSignedIn();
  await app.pages.refresh();
}

start();

// ════════════════════════════ END OF FILE ════════════════════════════
