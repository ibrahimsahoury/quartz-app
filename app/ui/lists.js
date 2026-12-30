// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/lists.js — cutting a long list into groups, and finding names and places in it.
// ══════════════════════════════════════════════════════════════════════
// → Map of a key → its rows, in the order they came. e.g. groupBy(lines, (line) => line.invoice_id).get(id) ?? []
// Map.groupBy does the same, but older iPhones don't have it.
export function groupBy(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(row);
  }
  return groups;
}

// → Map of the id of each → its name. For one name after another out of a long list, where find() would go through the list for each of them.
export const namesById = (rows) => new Map(rows.map(({ id, name }) => [id, name]));

// → placeOf(one): its place in the list, -1 when it is not there. As indexOf, which looks through thousands of materials for each question.
export function placesIn(list) {
  const places = new Map(list.map((one, place) => [one, place]));
  return (one) => places.get(one) ?? -1;
}

// The list in parts of so many; the last one has the rest. e.g. partsOf([1, 2, 3], 2) → [[1, 2], [3]]
export const partsOf = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, (index + 1) * size));

// ════════════════════════════ END OF FILE ════════════════════════════
