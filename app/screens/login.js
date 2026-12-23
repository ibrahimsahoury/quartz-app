// ══════════════════════════════════════════════════════════════════════
//  📄 app/screens/login.js — everything before the program opens.
//  #login: signing in with the PIN, the face or the finger; «نسيت رقمي السري», and choosing the new PIN after the owner approved.
//  #setup: the owner's account, once, with his one-time code. #setup=CODE fills the code by itself.
//  #change-pin: an employee whose PIN the owner gave chooses his own first.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THE CARD
//    2. LOGIN
//    3. FACE OR FINGER
//    4. FORGOTTEN PIN
//    5. THE OWNER'S FIRST TIME
//    6. CHOOSING HIS OWN PIN
// ══════════════════════════════════════════════════════════════════════
import { ActionError } from '../data/connection.js';
import { canUsePasskey, forgetPasskey, keptPasskey, signWithPasskey } from '../data/passkey.js';
import { html } from '../ui/html.js';
import { smallIcon } from '../ui/icons.js';
import { canInstall, installApp } from '../ui/install.js';
import { pinField, picture, textField } from '../ui/parts.js';
import { cleanText, latinDigits, PIN_MIN_DIGITS, readName, readNewPin } from '../ui/text.js';
import { explain, notice } from '../ui/windows.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THE CARD
// ──────────────────────────────────────────────────────────────────────
const PIN_HINT = `أرقام فقط، ${PIN_MIN_DIGITS} أرقام على الأقل.`;

const usernameField = (value) =>
  textField({ name: 'username', label: 'اسم المستخدم', kind: 'latin', value, maxLength: 30, autocomplete: 'username' });

// The white card in the middle. submit: the action of its form; message: a good word above the form.
export function cardPage({ title, text = '', message = '', submit, fields, submitLabel, links = null }) {
  return html`<div class="au-wrap"><section class="au-card">
    <div class="au-brand">${picture('mark.png')}<b>QUARTZ</b></div>
    <h1>${title}</h1>
    ${text !== '' && html`<p class="muted">${text}</p>`}
    ${message !== '' && html`<div class="okbox" role="status">${message}</div>`}
    <form data-submit="${submit}" novalidate>${fields}
      <div class="err" data-error role="alert" hidden></div>
      <button type="submit" class="btn primary big">${submitLabel}</button></form>
    ${links}
  </section></div>`;
}

// The button under the form, here and on the locked screen
export const fingerButton = (label) => html`<button type="button" class="btn big au-bio" data-act="useFinger">
  ${smallIcon('fingerprint', 24)}<span>${label}</span></button>`;

function readUsername(form) {
  const username = latinDigits(cleanText(form.elements.username.value));
  if (username === '') {
    throw new ActionError('أدخل اسم المستخدم.');
  }
  return username;
}

// ──────────────────────────────────────────────────────────────────────
//  2. LOGIN
// ──────────────────────────────────────────────────────────────────────
const LOGIN_ANSWERS = {
  wrong:          'اسم المستخدم أو الرقم السري غير صحيح.',
  locked:         'محاولات خاطئة كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى، أو راجع المدير.',
  stopped:        'حسابك موقوف، راجع المدير.',
  device_waiting: 'هذا الجهاز جديد، وقد وصل طلبه إلى المدير. ادخل من جديد بعد أن يوافق.',
  device_refused: 'رفض المدير دخول هذا الجهاز. راجع المدير.',
};

export function loginPage(app) {
  const state = { step: 'login', username: '', message: '' };

  function moveTo(step, message = '') {
    state.step = step;
    state.message = message;
    app.pages.redraw();
  }

  // installing comes before signing in: on iPhone the icon counts as a new phone, and the owner would have to approve twice
  const loginLinks = () => html`<button type="button" class="linkb" data-act="forgot">نسيت رقمي السري؟</button>
    ${canInstall() && html`<button type="button" class="linkb" data-act="install">تنزيل التطبيق على الجهاز</button>`}`;
  const backLink = html`<button type="button" class="linkb" data-act="back">العودة إلى الدخول</button>`;

  // whose finger opens the program on this phone, until he types another name
  const shownUsername = () => (state.username === '' ? keptPasskey()?.username ?? '' : state.username);

  const steps = {
    login: () => cardPage({
      title: 'تسجيل الدخول', message: state.message, submit: 'logIn', submitLabel: 'دخول',
      links: html`${fingerButton('الدخول ببصمة الوجه أو الإصبع')}${loginLinks()}`,
      fields: html`${usernameField(shownUsername())}${pinField({ name: 'pin', label: 'الرقم السري', autocomplete: 'current-password' })}`,
    }),
    forgot: () => cardPage({
      title: 'نسيت رقمي السري', message: state.message, submit: 'askNewPin', submitLabel: 'إرسال', links: backLink,
      text: 'أدخل اسم المستخدم، فيصل طلبك إلى المدير. بعد موافقته ارجع إلى هنا من هذا الجهاز نفسه واختر رقمك الجديد.',
      fields: usernameField(state.username),
    }),
    choose: () => cardPage({
      title: 'اختر رقمك السري الجديد', message: 'وافق المدير على طلبك.', submit: 'choosePin', submitLabel: 'حفظ ودخول', links: backLink,
      fields: html`${pinField({ name: 'pin', label: 'الرقم السري الجديد', hint: PIN_HINT })}
        ${pinField({ name: 'repeated', label: 'أعد كتابة الرقم الجديد' })}`,
    }),
  };

  async function enter(username, pin) {
    const answer = await app.connection.logIn(username, pin);
    if (answer !== 'ok') {
      throw new ActionError(LOGIN_ANSWERS[answer]);
    }
    await open();
  }

  async function open() {
    Object.assign(state, { step: 'login', username: '', message: '' });
    await app.open();
  }

  // ── 2.1 Actions ───────────────────────────────────────────────────────
  return {
    render: () => steps[state.step](),
    actions: {
      forgot: () => moveTo('forgot'),
      install: () => installApp(),
      back: () => moveTo('login'),
      useFinger: async () => {
        if (await enterWithFinger(app)) {
          await open();
        }
      },
      logIn: async (form) => {
        state.username = readUsername(form);
        const pin = latinDigits(form.elements.pin.value).trim();
        if (pin === '') {
          throw new ActionError('أدخل رقمك السري.');
        }
        await enter(state.username, pin);
      },
      askNewPin: (form) => askNewPin(app, state, readUsername(form), moveTo),
      choosePin: async (form) => {
        const pin = readNewPin(form.elements.pin.value, form.elements.repeated.value);
        const answer = await app.connection.chooseNewPin(state.username, pin);
        if (answer !== 'ok') {
          throw new ActionError('لم يعد هذا الطلب صالحاً. أرسل طلباً جديداً.');
        }
        await enter(state.username, pin);
      },
    },
  };
}

// ──────────────────────────────────────────────────────────────────────
//  3. FACE OR FINGER
// ──────────────────────────────────────────────────────────────────────
const FINGER_ANSWERS = {
  ...LOGIN_ANSWERS,
  wrong:   'لم يتم التحقق من بصمتك. ادخل برقمك السري.',
  expired: 'انتهى وقت المحاولة. حاول مرة أخرى.',
  unknown: 'توقف الدخول بالبصمة على هذا الجهاز. ادخل برقمك السري، ثم شغّلها من جديد من «حسابي».',
};

// → is he signed in now?
async function enterWithFinger(app) {
  if (keptPasskey() === null) {
    await explainFinger();
    return false;
  }
  const signed = await signWithPasskey(await app.connection.numberToSign());
  const answer = await app.connection.logInWithPasskey(signed);
  if (answer === 'unknown') {
    forgetPasskey();
  }
  if (answer !== 'ok') {
    throw new ActionError(FINGER_ANSWERS[answer]);
  }
  return true;
}

// The button is there on every phone; on this one nobody has turned it on.
async function explainFinger() {
  const canUse = await canUsePasskey();
  await explain({
    title: 'الدخول ببصمة الوجه أو الإصبع',
    text: canUse ? 'لم تُشغَّل البصمة على هذا الجهاز بعد. ادخل الآن باسم المستخدم والرقم السري، ثم شغّلها من «الإعدادات»، «حسابي».'
      : 'هذا الجهاز لا يدعم الدخول ببصمة الوجه أو الإصبع. ادخل باسم المستخدم والرقم السري.',
  });
}

// ──────────────────────────────────────────────────────────────────────
//  4. FORGOTTEN PIN
// ──────────────────────────────────────────────────────────────────────
// Sends the request; or, when the owner already answered the last one, shows his answer.
async function askNewPin(app, state, username, moveTo) {
  state.username = username;
  const lastRequest = await app.connection.newPinState(username);
  if (lastRequest === 'approved') {
    moveTo('choose');
    return;
  }
  await app.connection.askNewPin(username);
  // the same words for every username, so nobody learns which ones exist
  moveTo('forgot', 'وصل طلبك إلى المدير. بعد موافقته ارجع إلى هنا وأدخل اسم المستخدم نفسه.');
}

// ──────────────────────────────────────────────────────────────────────
//  5. THE OWNER'S FIRST TIME
// ──────────────────────────────────────────────────────────────────────
const SETUP_ANSWERS = {
  wrong_code:  'رمز الإعداد غير صحيح.',
  done_before: 'حساب المدير موجود من قبل. ادخل من صفحة الدخول.',
};

export function setupPage(app) {
  const codeInAddress = () => decodeURIComponent(location.hash.split('=')[1] ?? '');

  return {
    render: () => cardPage({
      title: 'إعداد حساب المدير', submit: 'createOwner', submitLabel: 'إنشاء الحساب والدخول',
      text: 'هذه الخطوة لمرة واحدة فقط. اختر اسم المستخدم والرقم السري اللذين ستدخل بهما دائماً.',
      fields: html`
        ${textField({ name: 'setupCode', label: 'رمز الإعداد', kind: 'latin', value: codeInAddress(), maxLength: 60 })}
        ${textField({ name: 'ownerName', label: 'اسمك', maxLength: 60 })}
        ${textField({ name: 'username', label: 'اسم المستخدم', kind: 'latin', maxLength: 30, note: 'أحرف إنجليزية وأرقام، من 3 إلى 30.' })}
        ${pinField({ name: 'pin', label: 'الرقم السري', hint: PIN_HINT })}
        ${pinField({ name: 'repeated', label: 'أعد كتابة الرقم السري' })}`,
    }),
    actions: {
      createOwner: async (form) => {
        const setupCode = cleanText(form.elements.setupCode.value);
        if (setupCode === '') {
          throw new ActionError('أدخل رمز الإعداد.');
        }
        const name = readName(form.elements.ownerName.value, 'أدخل اسمك.');
        const username = readUsername(form);
        if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) {
          throw new ActionError('اسم المستخدم أحرف إنجليزية وأرقام فقط، من 3 إلى 30.');
        }
        const pin = readNewPin(form.elements.pin.value, form.elements.repeated.value);

        const answer = await app.connection.createOwner({ setupCode, name, username, pin });
        if (answer !== 'ok') {
          throw new ActionError(SETUP_ANSWERS[answer]);
        }
        await app.connection.logIn(username, pin);
        await app.open();
      },
    },
  };
}

// ──────────────────────────────────────────────────────────────────────
//  6. CHOOSING HIS OWN PIN
// ──────────────────────────────────────────────────────────────────────
export const PIN_CHANGE_ANSWERS = {
  wrong:  'الرقم السري الحالي غير صحيح.',
  locked: 'محاولات خاطئة كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى.',
};

// The three boxes of a PIN change, here and in «حسابي».
export const pinChangeFields = () => html`
  ${pinField({ name: 'oldPin', label: 'الرقم السري الحالي', autocomplete: 'current-password' })}
  ${pinField({ name: 'pin', label: 'الرقم السري الجديد', hint: PIN_HINT })}
  ${pinField({ name: 'repeated', label: 'أعد كتابة الرقم الجديد' })}`;

export async function changePin(app, form) {
  const oldPin = latinDigits(form.elements.oldPin.value).trim();
  const newPin = readNewPin(form.elements.pin.value, form.elements.repeated.value);
  if (newPin === oldPin) {
    throw new ActionError('الرقم الجديد هو نفسه الحالي. اختر رقماً آخر.');
  }
  const answer = await app.connection.changeMyPin(oldPin, newPin);
  if (answer !== 'ok') {
    throw new ActionError(PIN_CHANGE_ANSWERS[answer]);
  }
}

export function changePinPage(app) {
  return {
    render: () => cardPage({
      title: 'اختر رقمك السري', submit: 'save', submitLabel: 'حفظ ومتابعة', fields: pinChangeFields(),
      text: `أهلاً ${app.account.name}. عيّن لك المدير رقماً مؤقتاً، فاختر رقمك الخاص قبل المتابعة.`,
      links: html`<button type="button" class="linkb" data-act="logOut">تسجيل الخروج</button>`,
    }),
    actions: {
      save: async (form) => {
        await changePin(app, form);
        await app.open();
        notice('تم حفظ رقمك السري');
      },
      logOut: () => app.logOut(),
    },
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
