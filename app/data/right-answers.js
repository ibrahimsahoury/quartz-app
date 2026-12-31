// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/right-answers.js — what the database answers when it has done an action: one line for each action that saves.
//
//  Something on the way may say yes (200) in its own words, e.g. {"message":"gateway timeout"}, or with nothing at all. Taken for the database's
//  yes, a payment that never arrived reads as saved, and one that did arrive goes a second time under another request_id. So a yes is believed
//  only in the form that stands here. Whatever else comes is no answer (noAnswer in errors.js): what he sent stays where it is, and goes again
//  as it was.
//  ! A form that is too narrow holds a save for ever: every try is answered alike. So a line asks only for what each answer of its action has had
//    since the first day of the program. The database remembers what it answered, and gives that to a second try, also when a newer part of it has
//    more to say by then. A key more is always right: the database is brought up to date before the program. (So an answer may get a key more, and
//    never another form: phones that still run the program of before would take it for no answer.)
//  (right-answers.test.js holds the table against supabase/migrations, and against what the database really answered)
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. FORMS
//    2. WHAT EACH ACTION ANSWERS
//    3. IS IT THE ANSWER?
// ══════════════════════════════════════════════════════════════════════
import { isObject } from './errors.js';

// ──────────────────────────────────────────────────────────────────────
//  1. FORMS
// ──────────────────────────────────────────────────────────────────────
// Each is a function: (answer, status) → does it have this form?
const isText   = (answer) => typeof answer === 'string';
const isNumber = (answer) => typeof answer === 'number';
const isList   = (answer) => Array.isArray(answer);
const isId     = (answer) => isText(answer) && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(answer);
const orNull   = (isRight) => (answer) => answer === null || isRight(answer);
const oneOf    = (...words) => (answer) => words.includes(answer);
// An object with at least these keys. parts: { key: the form of what stands there }. ! A key that is not there has no form
const holding  = (parts) => (answer) => isObject(answer) && Object.entries(parts).every(([key, isRight]) => isRight(answer[key]));

// What has nothing to say when it is done is told by a status of its own. ! An empty 200 is a page without a word, or an answer that was cut to nothing.
const DONE_WITHOUT_A_WORD = 204;
const isNothing = (answer, status) => answer === null && status === DONE_WITHOUT_A_WORD;

// ──────────────────────────────────────────────────────────────────────
//  2. WHAT EACH ACTION ANSWERS
// ──────────────────────────────────────────────────────────────────────
const VOUCHER = holding({ voucher_number: orNull(isText) });   // null: it took no new money, only a balance in favour of whoever pays
const RETURN  = holding({ return_id: isId, number: isText });
const ADVANCE = holding({ number: isNumber });
const CANCEL  = holding({ cancelled: isNumber });

// Counted as the driver counted, or with a reason: saved. Counted otherwise: not saved, and what differs
const isCount = (answer) => isObject(answer) && (answer.saved === true || (answer.saved === false && isList(answer.differs)));

// What became of a work (public.what_became_of): what is saved comes with the answer that it had
const isFate = (answer) => isObject(answer)
  && (['nothing', 'unknown'].includes(answer.was) || (answer.was === 'saved' && (answer.answer ?? null) !== null));

const NOT_HIS_PIN = ['wrong', 'locked'];
const PIN_TRIED   = oneOf('ok', ...NOT_HIS_PIN);
const DONE_BY_PIN = oneOf('done', ...NOT_HIS_PIN);

const SAY_NOTHING = [
  'add_restore_part', 'approve_return', 'back_to_delivery', 'back_to_loading', 'bring_back_iron_purchase', 'bring_back_order', 'bring_back_production',
  'bring_back_raw_purchase', 'cancel_return', 'change_driver', 'change_line_price', 'confirm_loading_difference', 'decide_device', 'decide_pin_request',
  'delete_invoice', 'delete_iron_purchase', 'delete_order', 'delete_production', 'delete_raw_purchase', 'mark_notifications_read', 'note_backup',
  'reject_return', 'remove_passkey', 'remove_push_phone', 'reopen_return', 'save_families_order', 'save_opening_stock', 'save_parts', 'save_passkey',
  'save_push_phone', 'set_employee_pin', 'set_my_notifications_off', 'set_order_taker', 'set_stopped', 'update_invoice', 'update_iron_purchase',
  'update_loading', 'update_order', 'update_production', 'update_raw_purchase',
];

const RIGHT_ANSWERS = {
  ...Object.fromEntries(SAY_NOTHING.map((name) => [name, isNothing])),

  // ── What makes something new (request_id) names what it made ──
  create_order:            holding({ order_id: isId, order_number: isText }),
  load_order:              holding({ invoice_number: isText, rest_order_number: orNull(isText) }),   // null: no order for the rest
  finish_delivery:         holding({ invoice_number: isText, receipt_number: orNull(isText) }),      // null: he reported nothing
  receive_return:          isCount,
  save_customer_return:    RETURN,
  save_free_return:        RETURN,
  settle_invoices:         VOUCHER,
  pay_supplier:            VOUCHER,
  add_customer_advance:    ADVANCE,
  add_supplier_advance:    ADVANCE,
  cancel_credit:           CANCEL,
  cancel_supplier_payment: CANCEL,
  create_raw_purchase:     holding({ purchase_id: isId, number: isNumber }),
  create_iron_purchase:    holding({ purchase_id: isId, number: isText }),   // e.g. 'IR-0001'
  save_adjustment:         holding({ number: isText }),
  create_production:       holding({ voucher_id: isId, number: isText }),
  save_customer:           isId,
  save_supplier:           isId,
  save_item:               isId,
  save_employee:           isId,

  // ── What is done with a PIN. ! A word that is none of these would read as done (askPin in screens/owner-tools.js) ──
  check_my_pin:            PIN_TRIED,
  change_my_pin:           PIN_TRIED,
  start_restore:           PIN_TRIED,
  restore_backup:          DONE_BY_PIN,
  stop_program:            DONE_BY_PIN,
  start_program:           DONE_BY_PIN,
  clear_activity:          DONE_BY_PIN,
  clear_everything:        DONE_BY_PIN,
  reset_movements:         DONE_BY_PIN,
  reset_openings:          DONE_BY_PIN,
  backup_data:             holding({ result: DONE_BY_PIN }),
  close_year:              holding({ result: oneOf('closed', 'blocked', 'changed', ...NOT_HIS_PIN) }),
  what_became_of_work:     isFate,   // what stands in it is held against the line of the work that was asked about: fateOf() of unanswered.js

  keep_look:               orNull(holding({ look: isNumber, held_until: isText })),   // null: the owner, or no look is left for him
  open_notification:       orNull(isText),   // where its paper stands by now. null: there is nothing to open any more

  // ── What is only read, and decided by: who he is, whether what the phone keeps is still true, and what stands in the way of his work ──
  account_now:             holding({ account: orNull(isObject), moment: orNull(isText) }),   // null: the owner stopped him, or his session was closed
  moment_now:              isText,
  read_together:           holding({ moment: isText, answers: isList }),
  definition_uses:         isList,   // ! what is no list would read as «nothing uses it», and the same for the blockers of a year
  year_blockers:           isList,
  stop_refusal:            isText,   // '': it may be stopped
  has_movements:           oneOf(true, false),
  my_notifications:        isList,
};

// What cannot be undone is asked about when its answer gets lost, and these answer also when nothing was done: a PIN that is not his, or what stands in
// the way. ! That is told at once, and the database writes nothing down of it: with «saved» comes the answer of a work that was done, this one alone.
const DONE = oneOf('done');
const ANSWERS_WHEN_DONE = {
  restore_backup: DONE, reset_movements: DONE, reset_openings: DONE, clear_everything: DONE, close_year: holding({ result: oneOf('closed') }),
};

// ──────────────────────────────────────────────────────────────────────
//  3. IS IT THE ANSWER?
// ──────────────────────────────────────────────────────────────────────
// answer: what came for this action under a yes, and its status. An action without a line here only reads, for a page: it is asked together with what else
// the page needs (read_together), and that has one.
export const isRightAnswer = (name, answer, status) => RIGHT_ANSWERS[name]?.(answer, status) ?? true;

// Is this what the action answered when it was done? Asked of what comes with «saved» (fateOf in unanswered.js)
export const isAnswerOfDone = (name, answer) => ANSWERS_WHEN_DONE[name]?.(answer) ?? isRightAnswer(name, answer);

// A new row of a table, which the database makes without a word
const MADE = 201;
export const isRowMade = ({ data, status }) => data === null && status === MADE;

// The row that was changed or deleted: it comes back with its id
export const isThatRow = (row, id) => isObject(row) && row.id === id;

// ════════════════════════════ END OF FILE ════════════════════════════
