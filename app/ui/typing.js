// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/typing.js — what he types, in every box of the program and of the login page.
//  Owner's rules: an Arabic digit becomes a latin one at once, and a box for a number takes no letters, Arabic or English.
//  A box for a number says what it takes in data-takes (parts.js); the pages find only what may stand there.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT A BOX TAKES
//    2. WRITING IN A BOX
//    3. LISTENING
// ══════════════════════════════════════════════════════════════════════
import { latinDigits, PIECES_DIGITS, STOCK_DIGITS, withoutMarks } from './text.js';
import { warn } from './windows.js';

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT A BOX TAKES
// ──────────────────────────────────────────────────────────────────────
// most: the most digits before a dot, unless the box says another number in data-most
// ! A dot and a comma stay in a box for pieces as he typed them, and saving refuses them with words: without its dot, 2.5 would become 25.
const KINDS = {
  digits:  { shape: /^\d*$/, most: 20 },                    // a PIN, the number of a colour or of a cheque
  pieces:  { shape: /^[\d.,]*$/, most: PIECES_DIGITS },
  balance: { shape: /^-?[\d.,]*$/, most: STOCK_DIGITS },    // pieces that may be below zero
  amount:  { shape: /^[\d,]*(\.\d{0,3})?$/, most: 9 },      // money or a weight, to the fils or the gram
  phone:   { shape: /^\+?[\d -]*$/, most: 15 },
  plate:   { shape: /^[\d -]*$/, most: 12 },
};

// The text as such a box keeps it. A copied number often brings spaces, and marks that nobody sees.
// e.g. ' ١٬٥٠٠٫٢٥' → '1,500.25' · '123 456' in a box for digits → '123456'
export function numberText(text, takes) {
  const typed = withoutMarks(latinDigits(text)).replaceAll('،', ',').replace(/[−‐-―]/g, '-').replace(/\s/g, ' ');
  if (takes === 'digits') {
    return typed.replaceAll(' ', '');
  }
  return ['phone', 'plate'].includes(takes) ? typed.trimStart() : typed.trim();
}

const mostOf = ({ takes, most }) => Number(most ?? KINDS[takes].most);

// May this stand in the box, now or while he is still typing? box: its { takes, most }
export function mayStand(text, box) {
  const digitsBeforeDot = text.split('.')[0].replace(/\D/g, '');
  return KINDS[box.takes].shape.test(text) && digitsBeforeDot.length <= mostOf(box);
}

const refusalText = (box) => `تقبل هذه الخانة أرقاماً فقط: ${mostOf(box)} على الأكثر${box.takes === 'amount' ? '، و3 بعد النقطة' : ''}.`;

// ──────────────────────────────────────────────────────────────────────
//  2. WRITING IN A BOX
// ──────────────────────────────────────────────────────────────────────
// The cursor stays where he types.
function write(box, text, from, to) {
  box.value = text;
  if (box.selectionStart !== null) {   // a box for an email has no cursor that a program may move
    box.setSelectionRange(from, to);
  }
}

// → was there an Arabic digit?
function writeLatin(box) {
  const text = latinDigits(box.value);
  if (text === box.value) {
    return false;
  }
  write(box, text, box.selectionStart, box.selectionEnd);
  return true;
}

const NOTHING = { text: '', from: 0, to: 0 };
const lastRight = new WeakMap();   // box for a number → its last right { text, from, to }: from and to are the cursor
const remember = (box) => lastRight.set(box, { text: box.value, from: box.selectionStart, to: box.selectionEnd });

// What he deletes or undoes is never refused, so a wrong number that was saved long ago can be corrected.
const isWriting = ({ inputType }) => inputType === undefined || inputType === '' || inputType.startsWith('insert');
// More than one key at once: pasted, dropped, spoken or suggested by the keyboard. ! A word that is still being built comes whole with every key.
const isPasting = ({ inputType, data, isComposing }) => inputType?.startsWith('insertFrom') || (!isComposing && data?.length > 1);

// Was there a digit in what he pressed or pasted?
const hasDigit = ({ data }) => /\d/.test(latinDigits(data ?? ''));

function keepNumber(box, event) {
  const before = lastRight.get(box) ?? NOTHING;
  const text = numberText(box.value, box.dataset.takes);
  const isRefused = isWriting(event) && !mayStand(text, box.dataset);
  const isEmptyKey = event.inputType?.startsWith('insert') && text === before.text && !hasDigit(event);   // e.g. a space

  if (isRefused || isEmptyKey) {
    write(box, before.text, before.from, before.to);
    event.stopImmediatePropagation();   // ! nothing was written: no page may take it for his typing, e.g. for his answer about a photo
    if (isRefused && isPasting(event)) {   // a single key is just not written
      warn(refusalText(box.dataset));
    }
    return;
  }
  if (text !== box.value) {
    const cursor = numberText(box.value.slice(0, box.selectionStart), box.dataset.takes).length;
    write(box, text, cursor, cursor);
  }
  remember(box);
}

// ──────────────────────────────────────────────────────────────────────
//  3. LISTENING
// ──────────────────────────────────────────────────────────────────────
const isNumberBox = (box) => box.dataset?.takes !== undefined;
const isTextBox = (box) => box.matches('textarea, input:not([type="file"])');

// root: the whole document, once. ! It listens before the pages do (true), so they read the box as it should be.
export function listenToTyping(root) {
  const rememberNumber = ({ target }) => {
    if (isNumberBox(target)) {
      remember(target);
    }
  };
  root.addEventListener('focusin', rememberNumber, true);
  root.addEventListener('beforeinput', rememberNumber, true);
  root.addEventListener('input', (event) => {
    const { target, isComposing } = event;
    if (isNumberBox(target)) {
      keepNumber(target, event);
    } else if (isTextBox(target) && !isComposing) {
      writeLatin(target);
    }
  }, true);
  // An Android keyboard builds a word before it writes it: its digits are changed when the word is done, and the page is told.
  root.addEventListener('compositionend', ({ target }) => {
    if (isTextBox(target) && !isNumberBox(target) && writeLatin(target)) {
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, true);
}

// ════════════════════════════ END OF FILE ════════════════════════════
