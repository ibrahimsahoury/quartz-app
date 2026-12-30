// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/card-heights.js — a page that is drawn anew is as high as before, and so are its cards: he goes on seeing what he saw.
//
//  A new card that is far from the screen is only about as high as it will be (app.css). With other heights over him he would see another part
//  of the page than before. And a long list is drawn a moment after its page (ui/long-table.js): until then the page may be shorter than where
//  he stands.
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
// ! The view keeps its height until all that he looks at is drawn. Safari throws him up at once when the page is too short for a moment.
export function rememberHeights(view) {
  const isDown = window.scrollY > 0;   // at the top nothing is over him
  insides = new Map(isDown ? cardsOf(view).map((card) => [nameOf(card), insideOf(card)]) : []);
  if (!isDown) {
    return { giveBack: () => {} };
  }
  view.style.minHeight = `${view.getBoundingClientRect().height}px`;
  return {
    giveBack() {
      giveHeights(cardsOf(view));
      queueMicrotask(() => { view.style.minHeight = ''; });   // after the watcher of the long lists
    },
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
