// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/pressed.js — what he pressed on, found again after the page was drawn anew: a button, or the form that he sent
//
//  ! He decides on what he sees. A tap that waited until the page is true (ui/pages.js) goes on only when what he looked at is still the same:
//    a button of one record or line, e.g. «موافقة» in the card of RT-0001   its card
//    any button of a page of one record, e.g. #invoice/5                    the whole page
//    any other button, e.g. «إضافة»                                         the button itself
//  What he types is not among it, and goes along with its box (ui/drawn-anew.js).
//  After something that he saved himself he knows that the page is about to change, and the same button is enough: e.g. he takes one advance, and
//  presses «إضافة دفعة مقدمة» for the next one while the account is still being read.
//  ! A long list is compared with all of its rows, drawn or not (ui/long-table.js): how far he looked changes nothing, and what changed far under it does.
// ══════════════════════════════════════════════════════════════════════
import { wholeHtmlOf } from './long-table.js';

// What changes by itself, and shows him nothing else: a photo gets a new address with every reading, a button that works is marked, a card
// remembers its height (ui/card-heights.js).
const CHANGES_BY_ITSELF = /\?token=[^"]*|blob:[^"]*| aria-busy="true"| style="--inside: [^"]*"/g;

const lookOf = (text) => text?.replace(CHANGES_BY_ITSELF, '');

// What tells one card from another: the id of its record, or its place among the lines of one paper
const CARD_KEYS = ['id', 'index'];

const hasAnotherCard = (block, key, own) => [...block.querySelectorAll(`[data-${key}]`)].some((element) => element.dataset[key] !== own);

// How many steps up from the button what he decided on begins: the biggest part around it that shows nothing of another card.
function stepsToCard(button, view) {
  const key = CARD_KEYS.find((one) => button.dataset[one] !== undefined);
  if (key === undefined) {
    return 0;
  }
  let steps = 0;
  let block = button;
  while (block.parentElement !== view && !hasAnotherCard(block.parentElement, key, button.dataset[key])) {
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

const PRESSABLE = ':is([data-act], [data-submit]):not([data-more-rows] *)';   // none of an unseen place (ui/long-table.js)
// The marks of a button or a form, but not that it is being sent right now (submitForm in ui/windows.js)
const marksOf = (element) => JSON.stringify({ ...element.dataset, isBusy: undefined });

// button: or a form. → { findAgain() }: the same one in what stands on the page now, or null when it is gone or he should look again first.
// wholePage(): what the page shows at that moment, when all of it is one record, else null. isBeforeHisSave: he saved something himself, and what
// he sees is from before that
export function rememberPressed(button, view, { wholePage, isBeforeHisSave }) {
  const marks = marksOf(button);
  const buttonsLikeIt = () => [...view.querySelectorAll(PRESSABLE)].filter((other) => marksOf(other) === marks);
  const place = buttonsLikeIt().indexOf(button);
  const steps = stepsToCard(button, view);
  const isAllLookedAt = wholePage !== null && !isBeforeHisSave;
  const cardText = (card) => (card === null ? undefined : wholeHtmlOf(card));
  const lookedAt = (pressed) => lookOf(isAllLookedAt ? wholePage() : cardText(goUp(pressed, steps)));
  const lookBefore = lookedAt(button);
  // ! An index names only a place: after his save another line may stand there, so its card must still look the same.
  const isEnough = isBeforeHisSave && button.dataset.index === undefined;

  function findAgain() {
    const again = buttonsLikeIt()[place];
    return again !== undefined && (isEnough || lookedAt(again) === lookBefore) ? again : null;
  }
  return { findAgain };
}

// ════════════════════════════ END OF FILE ════════════════════════════
