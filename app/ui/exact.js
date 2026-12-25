// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/exact.js — amounts and weights worked out in whole numbers: the fils of a dinar, the grams of a kilo.
//
//  ! A computer holds most fractions only nearly (0.1). Multiplied, divided or added up as they are, a giant amount ends a fils away, and a half
//  goes down instead of up. So they become whole numbers first, the work is done in those, and only the result is dinars or kilos again.
//  Exact as long as an amount is under 8,796,093,022,208: a larger number has no room for each fils (docs/decisions.md).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHOLE FILS
//    2. PRODUCTS AND PRICES
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. WHOLE FILS
// ──────────────────────────────────────────────────────────────────────
export const FILS_IN_DINAR = 1000;
export const EXACT_BELOW = 2 ** 43;   // 8,796,093,022,208
const FILS_DIGITS = 3;
const HALF_A_FILS = 0.0005;

// Read from the digits that the amount is written with, which are those of the database. A half goes up. e.g. 1.0005 → 1001, −1.0005 → −1000
function filsInDigits(amount) {
  if (Math.abs(amount) < HALF_A_FILS) {
    return 0;   // the nearly nothing that is left of 0.3 − 0.2 − 0.1 is written «-2.7e-17»: those digits are not the first ones after the dot
  }
  const [dinars, fraction = ''] = String(amount).split('.');
  const fils = Number(dinars + fraction.slice(0, FILS_DIGITS).padEnd(FILS_DIGITS, '0'));
  const rest = Number(`${amount < 0 ? '-' : ''}0.${fraction.slice(FILS_DIGITS)}`);   // the part of one more fils
  return fils + Math.round(rest);
}

// The whole fils of an amount, or the whole grams of a weight in kilos. e.g. 1.5 → 1500
// ! 4,399,999,560,000.021 × 1000 is …021.5 for a computer. So the product counts only when it leads back to the amount, as it nearly always does;
// the digits are read for the others alone, because that takes 40 times as long and a report has hundreds of thousands of amounts.
export function wholeFils(amount) {
  const fils = Math.round(amount * FILS_IN_DINAR);
  return fils / FILS_IN_DINAR === amount ? fils : filsInDigits(amount);
}

// ──────────────────────────────────────────────────────────────────────
//  2. PRODUCTS AND PRICES
// ──────────────────────────────────────────────────────────────────────
// In BigInt: the products are longer than a usual number holds exactly. Nothing here is below zero.
const wide = (amount) => BigInt(wholeFils(amount));
// To the nearest whole number, and a half goes up as in the database: BigInt itself drops what is under one.
const divided = (whole, by) => (2n * whole + by) / (2n * by);

// Pairs multiplied and added up, to the fils or the gram. e.g. 120 pieces of 1.8 kg and 10 of 2.5 kg, [[120, 1.8], [10, 2.5]] → 241
// 9,999,999 pieces of 260,000.013 kg are 2,599,999,869,999.987 kg, and as fractions they are a gram more.
export function sumOfProducts(pairs) {
  const sum = pairs.reduce((all, [count, each]) => all + wide(count) * wide(each), 0n);
  return Number(divided(sum, BigInt(FILS_IN_DINAR))) / FILS_IN_DINAR;
}

// What one of them costs, or `per` of them, when qty (above zero) cost this amount together: to the fils, as the database says it.
// e.g. 32 kg for 32.01 → 1000.313 for a ton (per: 1000). As fractions 32.01 ÷ 32 × 1000 is 1000.3124999999999, a fils less.
export function averagePrice(amount, qty, per = 1) {
  return Number(divided(wide(amount) * wide(per), wide(qty))) / FILS_IN_DINAR;
}

// ════════════════════════════ END OF FILE ════════════════════════════
