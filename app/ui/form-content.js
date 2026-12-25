// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/form-content.js — what a form holds, for the question «توجد تعديلات غير محفوظة» (ui/windows.js)
//
//  A button inside a form may change nothing: it opens a photo, it shows a list that he chooses nothing from, it is refused, or it
//  chooses what was chosen already. So a pressed button counts as a change only when the form holds something else afterwards than
//  before he pressed his first one. e.g. the colour's form: a tap on the ready colour that it has already, then «إلغاء» → it closes.
//  ! Looked at when he closes, not when the button's work ends: a list that he chose from fills the form after that work has ended.
// ══════════════════════════════════════════════════════════════════════

// What is left of a class or a style once the last one was taken away. It says nothing: he sees what he saw before it was ever there.
// e.g. a ready colour that was chosen and left again stands as <button class="">, and stood as <button> when the form opened.
const EMPTIED = / (?:class|style)=""/g;

// The mark of a button whose work goes on (runOnce of ui/windows.js): the program's own, and it goes by itself. It is there when he closes the
// form while a list is still being read, or on an older phone that never tells that he closed its photos without picking one.
const AT_WORK = / aria-busy="true"/g;

// → one text of everything the form holds: its title, lines and buttons as they stand, what is typed and ticked in its boxes, and what is
// drawn in it. ! Not the line of the error: a press that was only refused changed nothing.
export function contentOf(form) {
  const errorLine = form.querySelector('[data-error]').outerHTML;
  const shown = form.innerHTML.replace(errorLine, '').replace(EMPTIED, '').replace(AT_WORK, '');
  const boxes = [...form.querySelectorAll('input, select, textarea')].map((box) => `${box.value}|${box.checked === true}`);
  const drawings = [...form.querySelectorAll('canvas')].map((canvas) => canvas.toDataURL());
  return [shown, ...boxes, ...drawings].join('\n');
}

// ════════════════════════════ END OF FILE ════════════════════════════
