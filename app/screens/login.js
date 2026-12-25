// ══════════════════════════════════════════════════════════════════════
//  📄 app/screens/login.js — everything before the program opens.
//  #login: signing in with the PIN, the face or the finger; «نسيت رقمي السري», and choosing the new PIN after the owner approved. The owner
//  himself chooses his with a code that reached his email.
//  #setup: the owner's account, once, with his one-time code. #setup=CODE fills the code by itself.
//  #change-pin: an employee whose PIN the owner gave chooses his own first.
//  #stopped: in place of the program while the owner has stopped it for everybody.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THE CARD
//    2. LOGIN
//    3. FACE OR FINGER
//    4. FORGOTTEN PIN
//    5. THE OWNER'S FIRST TIME
//    6. CHOOSING HIS OWN PIN
//    7. STOPPED FOR EVERYBODY
// ══════════════════════════════════════════════════════════════════════
import { ActionError, tellingMayBeDone } from '../data/connection.js';
import { forgetLook, lookOfIcon } from '../data/look.js';
import { canUsePasskey, forgetPasskey, keptPasskey, signWithPasskey } from '../data/passkey.js';
import { letProgramBack } from '../data/program.js';
import { cardBrand } from '../ui/brand.js';
import { html } from '../ui/html.js';
import { smallIcon } from '../ui/icons.js';
import { canInstall, installApp, isInstalled } from '../ui/install.js';
import { pinField, textField } from '../ui/parts.js';
import { cleanText, latinDigits, PIN_MIN_DIGITS, readName, readNewPin } from '../ui/text.js';
import { explain, notice } from '../ui/windows.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THE CARD
// ──────────────────────────────────────────────────────────────────────
const PIN_HINT = `أرقام فقط، ${PIN_MIN_DIGITS} أرقام على الأقل.`;

// Long enough for the owner's email, which is as good as his user name
const usernameField = (value) =>
  textField({ name: 'username', label: 'اسم المستخدم', kind: 'latin', value, maxLength: 100, autocomplete: 'username' });

// The white card in the middle. submit: the action of its form; message: a good word above the form.
export function cardPage({ title, text = '', message = '', submit, fields, submitLabel, links = null }) {
  return html`<div class="au-wrap"><section class="au-card">
    ${cardBrand()}
    <h1>${title}</h1>
    ${text !== '' && html`<p class="muted">${text}</p>`}
    ${message !== '' && html`<div class="okbox" role="status">${message}</div>`}
    <form data-submit="${submit}" novalidate>${fields}
      <div class="err" data-error role="alert" hidden></div>
      <button type="submit" class="btn primary big">${submitLabel}</button></form>
    ${links}
  </section></div>`;
}

// The two boxes of a new PIN
const newPinFields = () => html`
  ${pinField({ name: 'pin', label: 'الرقم السري الجديد', hint: PIN_HINT })}
  ${pinField({ name: 'repeated', label: 'أعد كتابة الرقم الجديد' })}`;

// The code that reached the owner's email, here and in «حسابي»
export const codeField = () => textField({ name: 'code', label: 'الرمز', kind: 'digits', maxLength: 12, autocomplete: 'one-time-code' });
export const WRONG_CODE = 'الرمز غير صحيح أو انتهى وقته. استعمل آخر رمز وصلك.';
const TOO_MANY_CODES = 'محاولات خاطئة كثيرة. انتظر ساعة ثم حاول مرة أخرى.';

export function readCode(form) {
  const code = latinDigits(form.elements.code.value).replaceAll(' ', '');
  if (code === '') {
    throw new ActionError('أدخل الرمز الذي وصل إلى بريدك.');
  }
  return code;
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
  wrong:           'اسم المستخدم أو الرقم السري غير صحيح.',
  locked:          'محاولات خاطئة كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى، أو راجع المدير.',
  stopped:         'حسابك موقوف، راجع المدير.',
  program_stopped: 'أوقف المدير البرنامج الآن. لا يمكن الدخول حتى يشغّله من جديد.',
  device_waiting:  'هذا الجهاز جديد، وقد وصل طلبه إلى المدير. ادخل من جديد بعد أن يوافق.',
  device_refused:  'رفض المدير دخول هذا الجهاز. راجع المدير.',
  install_again:   'مرّ أسبوع بلا دخول من هذه الأيقونة، فلم تعد لك. احذف التطبيق من جهازك، ثم افتح الرابط ونزّله من جديد لتتغير الأيقونة والاسم.',
  wrong_code:      WRONG_CODE,
  code_locked:     TOO_MANY_CODES,
};
const CODE_MAY_BE_USED = 'وإن لم يُقبل الرمز بعدها فعد إلى الدخول بعد خمس دقائق ليصلك رمز جديد.';

const NOBODY = { username: '', pin: '' };

export function loginPage(app) {
  // pin: kept only while the owner looks for the code that lets his new phone in · renewed: whose new PIN was saved here, while he is not in with it yet
  const state = { step: 'login', ...NOBODY, renewed: NOBODY };

  function moveTo(step) {
    state.step = step;
    app.pages.redraw();
  }

  // installing comes before signing in: on iPhone the icon counts as a new phone, and the owner would have to approve twice
  const loginLinks = () => html`<button type="button" class="linkb" data-act="forgot">نسيت رقمي السري؟</button>
    ${canInstall() && html`<button type="button" class="linkb" data-act="install">تنزيل التطبيق على الجهاز</button>`}`;
  const backLink = html`<button type="button" class="linkb" data-act="back">العودة إلى الدخول</button>`;

  // whose finger opens the program on this phone, until he types another name
  const shownUsername = () => (state.username === '' ? keptPasskey()?.username ?? '' : state.username);

  // message: that his request was sent
  const forgotCard = (message) => cardPage({
    title: 'نسيت رقمي السري', message, submit: 'askNewPin', submitLabel: 'إرسال',
    text: 'أدخل اسم المستخدم، فيصل طلبك إلى المدير. بعد موافقته ارجع إلى هنا من هذا الجهاز نفسه واختر رقمك الجديد.',
    fields: usernameField(state.username),
    links: html`<button type="button" class="linkb" data-act="haveCode">أنا المدير ومعي رمز من بريدي</button>${backLink}`,
  });

  const steps = {
    login: () => cardPage({
      title: 'تسجيل الدخول', submit: 'logIn', submitLabel: 'دخول',
      links: html`${fingerButton('الدخول ببصمة الوجه أو الإصبع')}${loginLinks()}`,
      fields: html`${usernameField(shownUsername())}${pinField({ name: 'pin', label: 'الرقم السري', autocomplete: 'current-password' })}`,
    }),
    forgot: () => forgotCard(''),
    waiting: () => forgotCard(REQUEST_SENT),
    refused: () => cardPage({ title: 'رفض المدير طلبك', submit: 'askAgain', submitLabel: 'إعادة الطلب', links: backLink, fields: '' }),
    choose: () => cardPage({
      title: 'اختر رقمك السري الجديد', message: 'وافق المدير على طلبك.', submit: 'choosePin', submitLabel: 'حفظ ودخول', links: backLink,
      fields: newPinFields(),
    }),
    code: () => cardPage({
      title: 'استعادة الرقم السري للمدير', submit: 'recover', submitLabel: 'حفظ ودخول', links: backLink,
      text: 'اكتب آخر رمز وصل إلى بريدك الإلكتروني. إن لم تجده فابحث عنه في البريد غير المرغوب فيه.',
      fields: html`${usernameField(state.username)}${codeField()}${newPinFields()}`,
    }),
    newPhone: () => cardPage({
      title: 'هذا الجهاز جديد', submit: 'letPhoneIn', submitLabel: 'دخول', links: backLink, fields: codeField(),
      text: 'اكتب الرمز الذي وصل إلى بريدك الإلكتروني. إن لم تجده فابحث عنه في البريد غير المرغوب فيه، أو وافق على هذا الجهاز من «الموافقات» على جهازك الآخر ثم ادخل من جديد.',
    }),
  };

  // answer: what the connection said to a login
  async function openAfter(answer) {
    if (answer === 'install_again') {
      forgetLook();
    }
    if (answer !== 'ok') {
      throw new ActionError(LOGIN_ANSWERS[answer]);
    }
    await open();
  }

  async function enter(username, pin) {
    const answer = await app.connection.logIn(username, pin, lookOfIcon(isInstalled()));
    if (answer === 'code_sent') {
      Object.assign(state, { username, pin });
      moveTo('newPhone');
      return;
    }
    await openAfter(answer);
  }

  async function open() {
    Object.assign(state, { step: 'login', ...NOBODY, renewed: NOBODY });
    await app.open();
  }

  // His new PIN, and he comes in with it. save(): sends it with his code or with the owner's approval · refusals: what he reads for each answer but 'ok'
  // ! Both work once. So when the PIN is saved and only the signing in fails, his next press signs him in and sends nothing else.
  async function enterWithNewPin(pin, save, refusals) {
    const { username, renewed } = state;
    if (renewed.username !== username || renewed.pin !== pin) {
      const answer = await tellingMayBeDone(save(), PIN_MAY_BE_SAVED);
      if (answer !== 'ok') {
        throw new ActionError(refusals[answer]);
      }
      state.renewed = { username, pin };
    }
    await enter(username, pin);
  }

  watchForAnswer(app, state, moveTo);

  // ── 2.1 Actions ───────────────────────────────────────────────────────
  return {
    render: () => steps[state.step](),
    actions: {
      forgot: () => moveTo('forgot'),
      install: () => installApp(),
      back: () => {
        Object.assign(state, { pin: '', renewed: NOBODY });
        moveTo('login');
      },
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
      letPhoneIn: async (form) =>
        openAfter(await tellingMayBeDone(app.connection.letPhoneIn(state.username, state.pin, readCode(form)), CODE_MAY_BE_USED)),
      askNewPin: (form) => askNewPin(app, state, readUsername(form), moveTo),
      askAgain: () => sendRequest(app, state, moveTo),
      haveCode: () => moveTo('code'),
      recover: async (form) => {
        state.username = readUsername(form);
        const code = readCode(form);
        const pin = readNewPin(form.elements.pin.value, form.elements.repeated.value);
        await enterWithNewPin(pin, () => app.connection.recover(state.username, code, pin), RECOVERY_ANSWERS);
      },
      choosePin: async (form) => {
        const pin = readNewPin(form.elements.pin.value, form.elements.repeated.value);
        await enterWithNewPin(pin, () => app.connection.chooseNewPin(state.username, pin), CHOOSING_ANSWERS);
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
const RECOVERY_ANSWERS = {
  wrong:  WRONG_CODE,
  locked: TOO_MANY_CODES,
};
const CHOOSING_ANSWERS = { not_approved: 'لم يعد هذا الطلب صالحاً. أرسل طلباً جديداً.' };
const PIN_MAY_BE_SAVED = 'وإن لم تُقبل المحاولة التالية فقد يكون رقمك السري الجديد حُفظ، فجرّب الدخول به.';

// the same words for every username, so nobody learns which ones exist
const REQUEST_SENT = 'وصل طلبك إلى المدير. وإن كنت المدير فسيصل رمز إلى بريدك.';

// What the owner answered to this phone → the card that says so
const ANSWER_STEPS = { approved: 'choose', refused: 'refused' };

async function sendRequest(app, state, moveTo) {
  await app.connection.askNewPin(state.username);
  moveTo('waiting');
}

// «إرسال». ! The answer to his last request comes first, so after a refusal nothing is sent again until he presses «إعادة الطلب».
// Sending while it still waits adds no request; it only gives the owner another code once the last one is old.
async function askNewPin(app, state, username, moveTo) {
  state.username = username;
  const answer = await app.connection.newPinState(username);
  if (answer in ANSWER_STEPS) {
    moveTo(ANSWER_STEPS[answer]);
    return;
  }
  await sendRequest(app, state, moveTo);
}

const LOOK_EVERY_MS = 15 * 1000;

// While his request waits the answer shows by itself: within seconds, or as soon as he comes back to the page.
function watchForAnswer(app, state, moveTo) {
  async function look() {
    const { step, username } = state;
    if (step !== 'waiting' || document.hidden) {
      return;
    }
    try {
      const answer = await app.connection.newPinState(username);
      const isStillWaiting = state.step === 'waiting' && state.username === username;
      if (isStillWaiting && answer in ANSWER_STEPS) {
        moveTo(ANSWER_STEPS[answer]);
      }
    } catch (error) {
      if (!(error instanceof ActionError)) {
        throw error;
      }   // without internet: another time
    }
  }
  setInterval(look, LOOK_EVERY_MS);
  document.addEventListener('visibilitychange', look);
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
    // his old link brings him here again after his account was made
    load: async () => {
      if (await app.connection.hasOwner()) {
        app.pages.goInstead('login');
      }
    },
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
const PIN_MAY_BE_CHANGED = 'وإن رُفض رقمك الحالي بعدها فقد يكون الرقم الجديد حُفظ.';

// The three boxes of a PIN change, here and in «حسابي».
export const pinChangeFields = () => html`
  ${pinField({ name: 'oldPin', label: 'الرقم السري الحالي', autocomplete: 'current-password' })}${newPinFields()}`;

export async function changePin(app, form) {
  const oldPin = latinDigits(form.elements.oldPin.value).trim();
  const newPin = readNewPin(form.elements.pin.value, form.elements.repeated.value);
  if (newPin === oldPin) {
    throw new ActionError('الرقم الجديد هو نفسه الحالي. اختر رقماً آخر.');
  }
  const answer = await tellingMayBeDone(app.connection.changeMyPin(oldPin, newPin), PIN_MAY_BE_CHANGED);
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

// ──────────────────────────────────────────────────────────────────────
//  7. STOPPED FOR EVERYBODY
// ──────────────────────────────────────────────────────────────────────
// The program is not on this phone any more. The owner himself can still sign in from here.
export function stoppedPage(app) {
  // → is it stopped still? When it runs again the login page takes this one's place
  async function askAgain() {
    const isStopped = await app.connection.isProgramStopped();
    if (!isStopped) {
      letProgramBack();
      app.pages.goInstead('login');
    }
    return isStopped;
  }

  return {
    load: async () => {
      try {
        await askAgain();
      } catch (error) {
        if (!(error instanceof ActionError)) {
          throw error;
        }   // without internet: as far as this phone knows it is stopped
      }
    },
    render: () => cardPage({
      title: 'البرنامج متوقف الآن', submit: 'tryAgain', submitLabel: 'حاول مرة أخرى', fields: '',
      text: 'أوقفه المدير عن الجميع. عندما يشغّله من جديد تدخل من هنا برقمك السري.',
      links: html`<button type="button" class="linkb" data-act="signInAsOwner">دخول المدير</button>`,
    }),
    actions: {
      tryAgain: async () => {
        if (await askAgain()) {
          throw new ActionError('ما زال البرنامج متوقفاً.');
        }
      },
      signInAsOwner: () => app.pages.goTo('login'),
    },
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
