// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/windows.js — everything that opens over a page: forms, questions, and the «تم حفظ» notice.
//
//  Owner's rules kept here: a window closes only by its buttons (a tap outside shakes it), closing a changed form asks
//  first, every delete asks twice, and the notice stays until he presses «حسناً».
//  ! The second tap of a double tap answers nothing: the spot of a tap that closed something takes no tap for a moment, and nor does a window or
//    a notice that comes up, anywhere, before he could see it (ui/double-tap.js).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. A WINDOW
//    2. FORMS
//    3. QUESTIONS
//    4. A PHOTO
//    5. WAITING
//    6. NOTICE
// ══════════════════════════════════════════════════════════════════════
import { tellFailure, whileWanted } from '../data/connection.js';
import { listenToSilence } from '../data/patient-fetch.js';
import { restAfterTap, restAsNew } from './double-tap.js';
import { giveKeyboard, keepKeyboardOn, rememberUnderWindow } from './drawn-anew.js';
import { isContentChanged, rememberContent } from './form-content.js';
import { html, wholeNumbers } from './html.js';
import { buttonText, picture, togglePin } from './parts.js';

// ──────────────────────────────────────────────────────────────────────
//  1. A WINDOW
// ──────────────────────────────────────────────────────────────────────
const SHAKE_MS = 500;
const NEWS     = 'news';   // the look of a window that tells him what was saved

const CLOSED   = 'quartz-windows-closed';   // the document hears it when no window is open any more
const OPENED   = 'quartz-window-opened';    // and this one with every window that opens

// The window shakes anew at every refused press: the look starts again, and only the newest timer takes it off.
const shaking = new WeakMap();   // element → the timer that ends its shake
function shake(element) {
  clearTimeout(shaking.get(element));
  element.classList.remove('nudge');
  void element.offsetWidth;   // the browser forgets the look that ran, so the same one starts anew
  element.classList.add('nudge');
  shaking.set(element, setTimeout(() => element.classList.remove('nudge'), SHAKE_MS));
}

// Of the windows only the one on top takes a tap and the keyboard.
function letTopWork(windows) {
  windows.forEach((layer, index) => { layer.inert = index < windows.length - 1; });
}

// Only the window on top is worked with: what is under it takes neither a tap nor the keyboard.
function holdWhatIsUnder(root) {
  const windows = [...root.children];
  for (const part of document.querySelectorAll('.app, .tabbar')) {
    part.inert = windows.length > 0;
  }
  letTopWork(windows);
  document.body.classList.toggle('locked', windows.length > 0);
  restAfterTap();
  if (windows.length === 0) {
    document.dispatchEvent(new Event(CLOSED));
  }
}

// Puts a window over the page. → its element and the function that closes it
function openLayer(content, look = '') {
  const giveKeyboardBack = rememberUnderWindow();
  const layer = document.createElement('div');
  layer.className = `ovl ${look}`;
  layer.innerHTML = content.text;
  layer.addEventListener('pointerdown', (event) => {
    if (event.target === layer) {
      shake(layer.firstElementChild);
    }
  });
  const root = document.getElementById('modal-root');
  root.append(layer);
  holdWhatIsUnder(root);
  restAsNew();   // also one that no tap opened: a finger on its way to the page would land on it before he has seen it
  document.dispatchEvent(new Event(OPENED));

  // Another window may have opened over this one: then the keyboard stays there.
  function close() {
    const isOnTop = root.lastElementChild === layer;
    layer.remove();
    holdWhatIsUnder(root);
    if (isOnTop) {
      giveKeyboardBack();
      restAfterTap();   // once more: the keyboard of a phone may have come back with the cursor, and it moves what he sees
    }
  }
  return { layer, close };
}

export const isWindowOpen = () => document.body.classList.contains('locked');
export const untilWindowOpens = () => new Promise((resolve) => { document.addEventListener(OPENED, resolve, { once: true }); });

// Ends as soon as he closes the last window, or after so many milliseconds.
export const untilWindowsClose = (longestMs) => new Promise((resolve) => {
  function end() {
    clearTimeout(timer);
    document.removeEventListener(CLOSED, end);
    resolve();
  }
  const timer = setTimeout(end, longestMs);
  document.addEventListener(CLOSED, end);
});

// → a promise: no window is left on the screen (he closed the last one, or the program took them all away).
export const untilNoWindowIsLeft = () => new Promise((resolve) => { document.addEventListener(CLOSED, resolve, { once: true }); });

// work() runs every time the last window is closed, or with every window that opens.
export const whenWindowsClose = (work) => document.addEventListener(CLOSED, work);
export const whenWindowOpens = (work) => document.addEventListener(OPENED, work);

// The window on top shakes, as at a tap outside it: something was refused while it is open.
export function shakeTopWindow() {
  const top = document.getElementById('modal-root').lastElementChild;
  if (top !== null) {
    shake(top.firstElementChild);
  }
}

// Called when another page opens (ui/pages.js). ! The spot of his tap rests with it, as under any window that closed: the second tap of a
// double tap on a tile presses nothing in the page that the first one opened. The rest of that page takes his next tap at once.
export function closeAllWindows() {
  const root = document.getElementById('modal-root');
  root.replaceChildren();
  holdWhatIsUnder(root);
}

// For a save from a button in a window that he can close meanwhile. Called before it is sent. → a function that closes the windows of then.
// ! Not one that he has opened since: what he types there would be gone.
export function rememberWindows() {
  const root = document.getElementById('modal-root');
  const windows = [...root.children];
  return () => { windows.forEach((one) => one.remove()); holdWhatIsUnder(root); };
}

// What a window needs before it opens, e.g. the list to choose from. ! It opens only over what he pressed for it on: when he closed that window
// meanwhile, or opened another one, this one doesn't come up by itself over it. (When he left the page: data/memory.js.) → what read() gave
export function readForWindow(read) {
  const root = document.getElementById('modal-root');
  const front = root.lastElementChild;   // null: the page itself
  return whileWanted(() => root.lastElementChild === front, read);
}

// ──────────────────────────────────────────────────────────────────────
//  2. FORMS
// ──────────────────────────────────────────────────────────────────────
const LONGEST_WORK_MS = 30 * 1000;

// Opens a form. fields: html`…`; onSave(form) saves; it may throw an ActionError, which is shown, or return false: both keep
// the form open. actions: {name: (button, form, close) => …} for data-act buttons inside; an ActionError is shown too.
// buttons: [{act, label, look, isDisabled}] more of them beside the saving one. size: 'sm', '', 'lg' or 'xl'. saveLabel '' = nothing to save, only a
// choice to make, so closing asks nothing; cancelLabel '' = no such button. askToClose(): asked before a changed form closes (typed in, or
// holding something else than before the first button inside it was pressed: ui/form-content.js); false keeps it open. hasUnsaved(): would closing it
// lose something? It decides instead, for a form that shows more or less than it would save (a search, families, a fold), or that saves inside it.
// isPaper: nothing in it can be changed, and its main button makes a file of it: he may read on and close it meanwhile. → the <form>
export function openForm({ title, headline = null, fields, onSave, actions = {}, buttons = [], size = '', classes = '',
  saveLabel = 'حفظ', cancelLabel = 'إلغاء', askToClose = askToLoseChanges, isPaper = false, hasUnsaved = null }) {
  const { layer, close } = openLayer(html`
    <div class="sheet dform ${size} ${classes}" role="dialog" aria-modal="true" aria-label="${title}" tabindex="-1">
      <form novalidate autocomplete="off">
        <div class="shd"><h3>${wholeNumbers(title)}</h3>${headline}</div>
        <div class="sbody">${fields}<div class="err" data-error role="alert" hidden></div></div>
        <div class="sacts">${saveLabel !== '' && html`<button type="submit" class="btn primary">${buttonText(saveLabel)}</button>`}
          ${buttons.map(({ act, label, look = 'ghost', isDisabled = false }) => html`<button type="button" class="btn ${look}" data-act="${act}"
            ${isDisabled && 'disabled'}>${label}</button>`)}
          ${cancelLabel !== '' && html`<span class="end"><button type="button" class="btn ghost" data-act="close-form">${cancelLabel}</button></span>`}</div>
      </form>
    </div>`);
  const form = layer.querySelector('form');
  let isTyped = false;       // he typed or ticked something
  const isChanged = () => isTyped || isContentChanged(form);
  const wouldLose = hasUnsaved ?? (() => saveLabel !== '' && !isPaper && isChanged());

  form.addEventListener('input', (event) => {
    if (event.target.type !== 'search') {   // looking for something changes nothing
      isTyped = true;
    }
    showFormError(form, '');
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saveLabel === '') {
      return;
    }
    const isSaved = await submitForm(form, () => onSave(form), { isPaper });
    if (isSaved) {
      close();
    }
  });
  form.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-act]');
    if (button === null) {
      return;
    }
    if (button.dataset.act === 'toggle-pin') {
      togglePin(button);
    } else if (button.dataset.act === 'close-form') {
      if (!wouldLose() || await askToClose()) {
        close();
      }
    } else {
      rememberContent(form);
      await runOnce(button, () => runInForm(form, () => actions[button.dataset.act](button, form, close)));
    }
  });

  // on a phone the keyboard would cover the form before he read it, so there only the window itself is chosen
  const hasMouse = window.matchMedia('(hover: hover)').matches;
  const firstBox = hasMouse ? form.querySelector('input:not([readonly]):not([type="date"])') : null;
  giveKeyboard(() => (firstBox ?? form.parentElement).focus());
  return form;
}

export function showFormError(form, message) {
  const box = form.querySelector('[data-error]');
  box.innerHTML = wholeNumbers(message).text;
  box.hidden = message === '';
  if (message !== '') {
    box.scrollIntoView({ block: 'nearest' });
  }
}

// Runs what a button does, once at a time: a second tap on it while it works does nothing.
export async function runOnce(button, work) {
  if (button.hasAttribute('aria-busy')) {
    return;
  }
  button.setAttribute('aria-busy', 'true');
  // ! an older phone never tells that he closed its photos without picking one: the button must not stay asleep
  const wakeUp = setTimeout(() => button.removeAttribute('aria-busy'), LONGEST_WORK_MS);
  try {
    await work();
  } finally {
    clearTimeout(wakeUp);
    button.removeAttribute('aria-busy');
  }
}

// What went wrong stands in the form, or in a window of its own when he closed the form meanwhile.
function tellInForm(form, error) {
  tellFailure(error, form.isConnected ? (text) => showFormError(form, text) : (text) => explain({ title: 'لم يتم الإجراء', text }));
}

// What a button inside a form does; a refusal is shown inside the form.
async function runInForm(form, work) {
  showFormError(form, '');
  try {
    await work();
  } catch (error) {
    tellInForm(form, error);
  }
}

// While a form is being sent nobody changes what is in it: that would not be saved, and go away with the form without a word. ! It is locked in
// the very turn in which it is sent: a turn later his next letters are in it already, when the phone is busy. A check that refuses at once
// lets it go in the same turn, before the screen is drawn again, so the cursor and the keyboard stay as they are; where a browser takes
// the cursor off a locked form at once, it is put back. → a function that lets the form go
export function holdForm(form) {
  const cursorIn = form.contains(document.activeElement) ? document.activeElement : null;
  form.inert = true;
  return () => {
    form.inert = false;
    if (document.activeElement === document.body) {
      cursorIn?.focus({ preventScroll: true });
    }
  };
}

// Runs what a form does, once at a time; a refusal is shown inside the form. isPaper: nothing in it can be changed, so it isn't held meanwhile.
// → did it work? (`false` from work() = not yet)
export async function submitForm(form, work, { isPaper = false } = {}) {
  if (form.dataset.isBusy === 'yes') {
    return false;
  }
  form.dataset.isBusy = 'yes';
  const letGo = isPaper ? () => {} : holdForm(form);
  const submitButton = form.querySelector('[type=submit]');
  submitButton.disabled = true;
  showFormError(form, '');
  try {
    return await work() !== false;
  } catch (error) {
    tellInForm(form, error);
    return false;
  } finally {
    delete form.dataset.isBusy;
    submitButton.disabled = false;
    letGo();
  }
}

// ──────────────────────────────────────────────────────────────────────
//  3. QUESTIONS
// ──────────────────────────────────────────────────────────────────────
// image: a picture of the look, or '' for the letter «i». text: words, whose line breaks stay, or html`…`.
// buttons: [{answer, label, look}]; readyIndex: the one a keyboard presses at once. → the answer of the button he pressed
function ask({ title, text = '', image = '', isDanger = false, buttons, readyIndex = 0, look: layerLook = '' }) {
  return new Promise((resolve) => {
    const { layer, close } = openLayer(html`
      <div class="sheet sm confirm ${isDanger && 'danger'}" role="alertdialog" aria-modal="true" aria-label="${title}">
        <div class="sbody"><div class="cic" aria-hidden="true">${image === '' ? 'i' : picture(image)}</div><h3>${wholeNumbers(title)}</h3>
          ${text !== '' && html`<div class="ctext">${wholeNumbers(text)}</div>`}</div>
        <div class="sacts">${buttons.map(({ label, look }, index) => html`
          <button type="button" class="btn ${look}" data-index="${index}">${buttonText(label)}</button>`)}</div>
      </div>`, layerLook);
    layer.addEventListener('click', (event) => {
      const button = event.target.closest('[data-index]');
      if (button !== null) {
        close();
        resolve(buttons[Number(button.dataset.index)].answer);
      }
    });
    giveKeyboard(() => layer.querySelector('.sacts').children[readyIndex].focus());
  });
}

// → true for `yes`. Of a dangerous question «no» is the ready answer. isNews: it also tells him what was saved, like a notice
export function confirm({ title, text, yes, no = 'إلغاء', isDanger = false, isNews = false }) {
  const answer = ask({
    title, text, isDanger, image: isDanger ? 'warning.webp' : '', readyIndex: isDanger ? 1 : 0, look: isNews ? NEWS : '',
    buttons: [
      { answer: true, label: yes, look: isDanger ? 'danger-solid' : 'primary' },
      { answer: false, label: no, look: 'ghost' },
    ],
  });
  if (isNews) {   // the notices wait until he has read it, or until the program has taken it away with every other window
    allRead = Promise.all([allRead, Promise.race([answer, untilNoWindowIsLeft()])]);
  }
  return answer;
}

// A question with more than two answers, the first one ready. buttons: [{answer, label, look}]. → the answer he pressed
export const choose = ({ title, text, buttons, image = '' }) => ask({ title, text, buttons, image });

export function askToLoseChanges() {
  return confirm({ title: 'توجد تعديلات غير محفوظة', text: 'إذا أغلقت الآن فستضيع التعديلات.', yes: 'إغلاق دون حفظ',
    no: 'رجوع للتعديل', isDanger: true });
}

// Every delete asks twice. title, yes: other words for the first question; what: what is deleted, when it is not all of «name»;
// sure: other words for the second question
export async function confirmDelete(name, text, { title = `حذف «${name}»؟`, yes = 'حذف', what = `«${name}»`,
  sure = `سيتم حذف ${what} نهائياً ولا يمكن التراجع.` } = {}) {
  const isSure = await confirm({ title, text, yes, isDanger: true });
  if (!isSure) {
    return false;
  }
  return confirm({ title: 'هل أنت متأكد؟', text: sure, yes: 'نعم، احذف', no: 'لا، رجوع', isDanger: true });
}

// Says why something can't be done. otherLabel: a second button for what he can do instead. → did he press it?
export function explain({ title, text, otherLabel = '' }) {
  const buttons = [{ answer: false, label: 'حسناً', look: 'primary' }];
  if (otherLabel !== '') {
    buttons.push({ answer: true, label: otherLabel, look: '' });
  }
  return ask({ title, text, isDanger: true, image: 'warning.webp', buttons });
}

// ──────────────────────────────────────────────────────────────────────
//  4. A PHOTO
// ──────────────────────────────────────────────────────────────────────
// The photo over the whole screen; «إغلاق» closes it, and a tap beside it shakes the bar.
export function viewPhoto(address, title) {
  const { layer, close } = openLayer(html`
    <div class="qview-box" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="qview-bar"><b>${wholeNumbers(title)}</b><button type="button" class="btn sm">إغلاق</button></div>
      <div class="qview-img"><img src="${address}" alt="${title}"></div>
    </div>`, 'qview');
  const closeButton = layer.querySelector('button');
  closeButton.addEventListener('click', close);
  layer.querySelector('.qview-img').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) {
      shake(layer.querySelector('.qview-bar'));
    }
  });
  giveKeyboard(() => closeButton.focus());
}

// ──────────────────────────────────────────────────────────────────────
//  5. WAITING
// ──────────────────────────────────────────────────────────────────────
const SILENCE_TEXT = 'لم يصل رد من الخادم بعد، وما زال الانتظار جارياً.';

const workingWindow = (content, buttons = '') =>
  openLayer(html`<div class="sheet sm working" role="status"><div class="sbody">${content}</div>${buttons}</div>`);

// Covers the page while something long is made, and says when the server has been silent for long. stop(): what «إلغاء» does; without it there
// is no such button. → { tell(text) says how far it is, close() }
export function showWorking(text, stop = null) {
  const { layer, close } = workingWindow(html`<p>${text}</p><p data-silence hidden>${SILENCE_TEXT}</p>`,
    stop !== null && html`<div class="sacts"><button type="button" class="btn ghost">إلغاء</button></div>`);
  layer.querySelector('button')?.addEventListener('click', stop);
  const stopListening = listenToSilence(() => { layer.querySelector('[data-silence]').hidden = false; });
  return {
    tell: (newText) => { layer.querySelector('p').textContent = newText; },
    close: () => { stopListening(); close(); },
  };
}

let waitedCount = 0;      // how many works tellWhenSilent() waits for now: they share one window
let closeSilence = null;  // closes that window; null while there is none

// Waits for a long work without such a window: one covers the page only when the server has been silent for long. → what the work gave
export async function tellWhenSilent(work) {
  waitedCount += 1;
  const stopListening = listenToSilence(() => {
    // a page that is covered already says it there
    if (document.querySelector('.working') === null) {
      closeSilence = workingWindow(html`<p>${SILENCE_TEXT}</p>`).close;
    }
  });
  try {
    return await work;
  } finally {
    stopListening();
    waitedCount -= 1;
    if (waitedCount === 0) {
      closeSilence?.();
      closeSilence = null;
    }
  }
}

// ──────────────────────────────────────────────────────────────────────
//  6. NOTICE
// ──────────────────────────────────────────────────────────────────────
// Green for what was saved, red for what was deleted
export const notice = (text, isDelete = false) => showNotice(text, isDelete ? 'del' : 'ok', '✓');

// Red with «!» for what went wrong or was not accepted
export const warn = (text) => showNotice(text, 'del', '!');

// Without a tick for what was only filled in, and is still to be saved. e.g. «نُسخ صنفان (10 قطع) من «كرسي بيج». راجعهما ثم احفظ.»
export const tell = (text) => showNotice(text, 'info', 'i');

// Something was saved: he reads that at once. The page behind it is read again meanwhile, and a tap on it waits for that.
// isHere: of app.pages.rememberPlace(), from before it was sent. A page that he types on gives it: he may have left it since and come back.
// → a promise: the page was read, for whoever goes on with what is new on it
export function noticeSaved(app, text, isDelete = false, isHere = undefined) {
  const isRead = app.pages.showSaved(isHere);
  notice(text, isDelete);
  return isRead;
}

// Something was saved that he sees on another page: that one opens. ! When he went elsewhere while it was being saved he stays there.
// isHere: of app.pages.rememberPlace(), from before it was sent
export function noticeAndGo(app, isHere, address, text, isDelete = false) {
  if (!isHere()) {
    noticeSaved(app, text, isDelete, isHere);
    return;
  }
  app.pages.goTo(address);
  notice(text, isDelete);
}

// One notice after the other: what he has not read yet is never covered by the next one.
let allRead = Promise.resolve();

function showNotice(text, look, mark) {
  allRead = allRead.then(() => drawNotice(text, look, mark));
}

// The program is going from this phone: everything leaves the screen but what he has not read yet, e.g. the number of what he saved in this second.
// ! What stays must be worked with: a news window that stood under another one took no tap, and with that one gone nothing on the
// screen would ever take one. → a promise: he read it
export function leaveOnlyNews() {
  const root = document.getElementById('modal-root');
  root.replaceChildren(...root.querySelectorAll(`.${NEWS}`));
  letTopWork([...root.children]);
  giveKeyboard(() => root.lastElementChild?.querySelector('.sacts button')?.focus());
  document.querySelectorAll('.app, .tabbar').forEach((part) => { part.hidden = true; });
  return allRead;
}

// → a promise: he pressed «حسناً»
function drawNotice(text, look, mark) {
  const root = document.getElementById('notice-root');
  root.innerHTML = html`<div class="qnotice ${look}" role="status"><span class="qn-ic" aria-hidden="true">${mark}</span>
    <span class="qn-tx">${wholeNumbers(text)}</span><button type="button" class="btn primary qn-ok" aria-label="حسناً"></button></div>`.text;
  root.classList.add('qn-block');
  restAsNew();
  const button = root.querySelector('button');
  const letKeyboardGo = keepKeyboardOn(button);
  return new Promise((wasRead) => {
    button.addEventListener('click', () => {
      root.replaceChildren();
      root.classList.remove('qn-block');
      letKeyboardGo();
      restAfterTap();
      wasRead();
    });
  });
}

// ════════════════════════════ END OF FILE ════════════════════════════
