// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/counts.js — a number with its noun as Arabic writes it: «صنف واحد», «صنفان», «3 أصناف», «11 صنفاً», «100 صنف».
// ══════════════════════════════════════════════════════════════════════
import { amountText } from './text.js';

// Each: for 1, for 2, for 3–10, for 11–99, and for the rest (none, 100, a part of one)
const NOUNS = {
  adjustment: ['تسوية واحدة', 'تسويتان', 'تسويات', 'تسوية', 'تسوية'],
  assembly:   ['مادة تجميعية واحدة', 'مادتان تجميعيتان', 'مواد تجميعية', 'مادة تجميعية', 'مادة تجميعية'],
  box:        ['خانة واحدة', 'خانتان', 'خانات', 'خانة', 'خانة'],
  cheque:     ['شيك واحد', 'شيكان', 'شيكات', 'شيكاً', 'شيك'],
  color:      ['لون واحد', 'لونان', 'ألوان', 'لوناً', 'لون'],
  customer:   ['عميل واحد', 'عميلان', 'عملاء', 'عميلاً', 'عميل'],
  employee:   ['موظف واحد', 'موظفان', 'موظفين', 'موظفاً', 'موظف'],
  family:     ['عائلة واحدة', 'عائلتان', 'عائلات', 'عائلة', 'عائلة'],
  invoice:    ['فاتورة واحدة', 'فاتورتان', 'فواتير', 'فاتورة', 'فاتورة'],
  item:       ['صنف واحد', 'صنفان', 'أصناف', 'صنفاً', 'صنف'],
  itemNumber: ['رقم مادة واحد', 'رقما مادة', 'أرقام مواد', 'رقم مادة', 'رقم مادة'],
  minute:     ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة', 'دقيقة'],
  order:      ['طلب واحد', 'طلبان', 'طلبات', 'طلباً', 'طلب'],
  paper:      ['سند واحد', 'سندان', 'سندات', 'سنداً', 'سند'],
  piece:      ['قطعة واحدة', 'قطعتان', 'قطع', 'قطعة', 'قطعة'],
  sack:       ['شوال واحد', 'شوالان', 'شوالات', 'شوالاً', 'شوال'],
  set:        ['طقم واحد', 'طقمان', 'أطقم', 'طقماً', 'طقم'],
  stopped:    ['موقوف واحد', 'موقوفان', 'موقوفين', 'موقوفاً', 'موقوف'],
  stoppedCar: ['موقوفة واحدة', 'موقوفتان', 'موقوفات', 'موقوفة', 'موقوفة'],
  supplier:   ['مورد واحد', 'موردان', 'موردين', 'مورداً', 'مورد'],
  title:      ['مسمى واحد', 'مسميان', 'مسميات', 'مسمى', 'مسمى'],
  time:       ['مرة واحدة', 'مرتان', 'مرات', 'مرة', 'مرة'],
  vehicle:    ['سيارة واحدة', 'سيارتان', 'سيارات', 'سيارة', 'سيارة'],
};

// Which form a number asks for. e.g. 5 → 'few', 103 → 'few', 12 → 'many', 100 → 'other'
const RULES = new Intl.PluralRules('ar');

// Between Arabic words a sign goes to the wrong side of its number: «3-». These two letters, which nobody sees, keep them together.
const leftToRight = (text) => `\u2066${text}\u2069`;

// e.g. countText(2, 'item') → 'صنفان', countText(1500, 'piece') → '1,500 قطعة'. ! Below zero the number is always there, for its sign: '-2 قطعة'
export function countText(count, noun) {
  const [one, two, few, many, other] = NOUNS[noun];
  if (count === 1) {
    return one;
  }
  if (count === 2) {
    return two;
  }
  const number = count < 0 ? leftToRight(amountText(count)) : amountText(count);
  return `${number} ${{ few, many }[RULES.select(count)] ?? other}`;
}

// The word after what was counted, a verb or one with a pronoun: Arabic says it otherwise of one, of two and of more.
// e.g. wordFor(2, 'انقله', 'انقلهما', 'انقلها') → 'انقلهما'. ! A verb that stands before the number is the same for every number: «سيُخصم طقمان»
export const wordFor = (count, ofOne, ofTwo, ofMore) => ({ 1: ofOne, 2: ofTwo }[count] ?? ofMore);

// How long from one moment to another. e.g. 75 minutes → '1:15 ساعة', 40 → '40 دقيقة', 3 → '3 دقائق'
export function durationText(from, to) {
  const MS_PER_MINUTE = 60 * 1000;
  const minutes = Math.max(1, Math.round((new Date(to) - new Date(from)) / MS_PER_MINUTE));
  return minutes < 60 ? countText(minutes, 'minute') : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} ساعة`;
}

// ════════════════════════════ END OF FILE ════════════════════════════
