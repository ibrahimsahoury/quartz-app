// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/pressed.js — what he pressed on, found again after the page was drawn anew
//
//  ! He decides on what he sees. A tap that waited until the page is true (ui/pages.js) goes on only when what he looked at is still the same:
//    a button of one record, e.g. «موافقة» in the card of RT-0001   its card
//    any button of a page of one record, e.g. #customer-account/5   the whole page
//    any other button, e.g. «إضافة»                                 the button itself
// ══════════════════════════════════════════════════════════════════════

// What changes by itself, and shows him nothing else: a photo gets a new address with every reading, a button that works is marked, a card
// remembers its height (ui/card-heights.js).
const CHANGES_BY_ITSELF = /\?token=[^"]*|blob:[^"]*| aria-busy="true"| style="--inside: [^"]*"/g;

const lookOf = (element) => element?.outerHTML.replace(CHANGES_BY_ITSELF, '');

const hasAnotherRecord = (block, id) => [...block.querySelectorAll('[data-id]')].some((element) => element.dataset.id !== id);

// How many steps up from the button what he decided on begins: the biggest part around it that shows nothing of another record.
function stepsToRecord(button, view) {
  let steps = 0;
  let block = button;
  while (block.parentElement !== view && !hasAnotherRecord(block.parentElement, button.dataset.id)) {
    block = block.parentElement;
    steps += 1;
  }
  return steps;
}

// → null when the new page is not as deep there
function goUp(element, steps) {
  let above = element;
  for (let step = 0; step < steps && above !== null; step += 1) {
    above = above.parentElement;
  }
  return above;
}

// → { findAgain() }: the same button in what stands on the page now, or null when it is gone or he should look again first.
// isOneRecord: the whole page shows one record
export function rememberPressed(button, view, isOneRecord) {
  const marks = JSON.stringify(button.dataset);
  const buttonsLikeIt = () => [...view.querySelectorAll('[data-act]')].filter((other) => JSON.stringify(other.dataset) === marks);
  const place = buttonsLikeIt().indexOf(button);
  const steps = button.dataset.id === undefined ? 0 : stepsToRecord(button, view);
  const lookedAt = (pressed) => lookOf(isOneRecord ? view : goUp(pressed, steps));
  const lookBefore = lookedAt(button);

  function findAgain() {
    const again = buttonsLikeIt()[place];
    return again !== undefined && lookedAt(again) === lookBefore ? again : null;
  }
  return { findAgain };
}

// ════════════════════════════ END OF FILE ════════════════════════════
