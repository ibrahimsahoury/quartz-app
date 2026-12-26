// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/card-heights.js — the cards of a page that is drawn anew are as high as before.
//
//  A new card that is far from the screen is only about as high as it will be (app.css). With other heights over him he would see another part
//  of the page than before.
// ══════════════════════════════════════════════════════════════════════
const cardsOf = (view) => [...view.querySelectorAll('.grid>[data-card], .ac-ctile')];
const nameOf = ({ dataset }) => dataset.card ?? dataset.go;

// How high the inside of a card is, as app.css counts it: without the padding and the border.
function insideOf(card) {
  const { paddingTop, paddingBottom, borderTopWidth, borderBottomWidth } = getComputedStyle(card);
  const around = [paddingTop, paddingBottom, borderTopWidth, borderBottomWidth].map(parseFloat);
  return around.reduce((left, px) => left - px, card.getBoundingClientRect().height);
}

let insides = new Map();   // the name of a card → how high its inside was when the page was drawn anew for the last time

// These cards count as high as they were. Also for those that come a moment after the drawing (ui/long-cards.js).
export function giveHeights(cards) {
  for (const card of cards.filter((one) => insides.has(nameOf(one)))) {
    card.style.setProperty('--inside', `${insides.get(nameOf(card))}px`);
  }
}

// → { giveBack }: called when the page was drawn anew
export function rememberHeights(view) {
  const isAtTop = window.scrollY === 0;   // then nothing is over him
  insides = new Map(isAtTop ? [] : cardsOf(view).map((card) => [nameOf(card), insideOf(card)]));
  return { giveBack: () => giveHeights(cardsOf(view)) };
}

// ════════════════════════════ END OF FILE ════════════════════════════
