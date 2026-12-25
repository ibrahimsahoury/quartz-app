// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/form-content.js — what a form holds, for the question «توجد تعديلات غير محفوظة» (ui/windows.js)
//
//  A button inside a form may change nothing: it opens a photo, it shows a list that he chooses nothing from, it is refused, or it
//  chooses what was chosen already. So a pressed button counts as a change only when the form holds something else afterwards than
//  before he pressed his first one. e.g. the colour's form: a tap on the ready colour that it has already, then «إلغاء» → it closes.
//  ! Looked at when he closes, not when the button's work ends: a list that he chose from fills the form after that work has ended.
//  ! What the program reads late and draws into the form by itself is no change of his: whoever draws it goes through drawByItself().
//  ! A form that shows more or less than it would save, e.g. one with a search or with families to choose from, isn't compared here: it says itself
//    what closing would lose (`hasUnsaved` of openForm()).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT IT HOLDS
//    2. DID HE CHANGE IT?
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT IT HOLDS
// ──────────────────────────────────────────────────────────────────────
// What is left of a class or a style once the last one was taken away. It says nothing: he sees what he saw before it was ever there.
// e.g. a ready colour that was chosen and left again stands as <button class="">, and stood as <button> when the form opened.
const EMPTIED = / (?:class|style)=""/g;

// The mark of a button whose work goes on (runOnce of ui/windows.js): the program's own, and it goes by itself. It is there when he closes the
// form while a list is still being read, or on an older phone that never tells that he closed its photos without picking one.
const AT_WORK = / aria-busy="true"/g;

// The saving button takes no press while the form is being sent (submitForm of ui/windows.js), and by itself it does again: no change either. It is so
// when the server refused and the program draws the numbers of now, before the form is let go.
const IS_SENDING = /(<button type="submit"[^>]*) disabled=""/g;

// → one text of what is typed, chosen and ticked in the boxes of a form
export const boxesOf = (form) => [...form.querySelectorAll('input, select, textarea')].map((box) => `${box.value}|${box.checked === true}`).join('\n');

// → one text of everything the form holds: its title, lines and buttons as they stand, what stands in its boxes, and what is drawn in it.
// ! Not the line of the error: a press that was only refused changed nothing.
export function contentOf(form) {
  const errorLine = form.querySelector('[data-error]').outerHTML;
  const shown = form.innerHTML.replace(errorLine, '').replace(EMPTIED, '').replace(AT_WORK, '').replace(IS_SENDING, '$1');
  const drawings = [...form.querySelectorAll('canvas')].map((canvas) => canvas.toDataURL());
  return [shown, boxesOf(form), ...drawings].join('\n');
}

// ──────────────────────────────────────────────────────────────────────
//  2. DID HE CHANGE IT?
// ──────────────────────────────────────────────────────────────────────
const heldBefore = new WeakMap();   // form → what it held before he pressed the first button inside it; not there: none was pressed

// Before the work of every button inside: only the first one counts.
export function rememberContent(form) {
  if (!heldBefore.has(form)) {
    heldBefore.set(form, contentOf(form));
  }
}

export const isContentChanged = (form) => heldBefore.has(form) && contentOf(form) !== heldBefore.get(form);

// draw() puts into an open form what the program has for it by itself, e.g. the goods of a return, after «إعادة المحاولة» or simply late.
// What he had changed before that stays a change. form: null for what stands in no form.
export function drawByItself(form, draw) {
  const isAsItWas = heldBefore.has(form) && !isContentChanged(form);
  draw();
  if (isAsItWas) {
    heldBefore.set(form, contentOf(form));
  }
}

// ════════════════════════════ END OF FILE ════════════════════════════
