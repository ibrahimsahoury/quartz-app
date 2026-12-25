// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/writing.js — does he write in a box of the page right now? Then it is not drawn anew under his hands (ui/pages.js).
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from '../data/age.js';

const WRITES_ON_MS = 5000;     // so long after his last letter in a box of the page, or after he went into it, he is still writing
const CHOOSES_ON_MS = 60_000;  // and so long he may still be looking for a day in its calendar, or for something in its list

// view: the element of the page. → a function that answers it
export function watchWriting(view) {
  let wroteAt = 0;   // when he went into a box of the page, or typed in it
  const noteWriting = () => { wroteAt = Date.now(); };
  view.addEventListener('focusin', noteWriting);
  view.addEventListener('input', noteWriting);

  // ! Not as long as the cursor stands in the box: on a computer it stays in a search for hours, and the page must not grow old there.
  return () => {
    const focused = document.activeElement;
    if (!view.contains(focused) || !focused.matches('input, select, textarea')) {
      return false;
    }
    return isYoung(wroteAt, focused.matches('select, [type="date"]') ? CHOOSES_ON_MS : WRITES_ON_MS);
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
