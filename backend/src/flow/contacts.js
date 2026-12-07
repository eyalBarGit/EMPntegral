import { todayIn, zonedToUtc } from "../lib/time.js";

/**
 * Manual follow-up bookkeeping: what happens to a lead when you send it a
 * template or log the outcome of a call, and which leads need you today.
 *
 * Pure functions, so the rules are easy to read and to test in one place.
 */

const DAY_MS = 86_400_000;
const addDays = (now, days) => new Date(now.getTime() + days * DAY_MS);

/** How far along the funnel each status is. Higher never moves back down. */
const RANK = {
  new: 0,
  awaiting_phone: 1,
  phone_received: 2,
  whatsapp_sent: 3,
  available: 4,
  no_answer: 4,
  follow_up: 5,
  call_scheduled: 6,
  registering: 7,
  registered: 8,
};
// A closed or hand-held lead that you write to again is back in play.
const rank = (status) => RANK[status] ?? -1;

const CLOSED = new Set(["registered", "not_relevant"]);
export const isClosed = (status) => CLOSED.has(status);

/** Days to wait for an answer before the lead comes back to the today list. */
export const FOLLOW_UP_DAYS = {
  afterFirstMessage: 2,
  afterFollowUp: 3,
  afterRegistrationMessage: 2,
  afterTalk: 3,
  afterNoAnswer: 1,
  afterRepeatedNoAnswer: 7,
};
export const NO_ANSWER_LIMIT = 3;

/**
 * Maps a template category from the templates app to a funnel stage. Matched
 * by words rather than ids so renaming or re-creating a category keeps working.
 */
export function stageForCategory(categoryName) {
  const name = String(categoryName ?? "");
  // Payment reminders are handled by hand: logged, but no status change and no reminder from here.
  if (/תשלום/.test(name)) return { status: null, days: null };
  if (/תלמיד/.test(name)) return { status: "registered", days: null };
  if (/הרשמה/.test(name)) return { status: "registering", days: FOLLOW_UP_DAYS.afterRegistrationMessage };
  if (/מעקב|אחרי שיחה|אחרי שיחת/.test(name)) return { status: "follow_up", days: FOLLOW_UP_DAYS.afterFollowUp };
  if (/מתעניין|חדש|פני/.test(name)) return { status: "whatsapp_sent", days: FOLLOW_UP_DAYS.afterFirstMessage };
  return { status: null, days: FOLLOW_UP_DAYS.afterFollowUp };
}

/** Lead patch after a WhatsApp template was opened for this lead. */
export function planAfterTemplate(lead, { title, categoryName }, now = new Date()) {
  const stage = stageForCategory(categoryName);
  const status = stage.status && rank(stage.status) > rank(lead.status) ? stage.status : lead.status;

  return {
    status,
    last_contact_at: now,
    last_contact_summary: `נשלחה הודעה: ${title}`,
    next_action_at: isClosed(status) || stage.days === null ? null : addDays(now, stage.days),
  };
}

/** Lead patch after a WhatsApp chat was opened without a template. */
export function planAfterFreeMessage(lead, now = new Date()) {
  const status = rank("whatsapp_sent") > rank(lead.status) ? "whatsapp_sent" : lead.status;
  return {
    status,
    last_contact_at: now,
    last_contact_summary: "נפתחה שיחת וואטסאפ",
    next_action_at: isClosed(status) ? lead.next_action_at ?? null : addDays(now, FOLLOW_UP_DAYS.afterFollowUp),
  };
}

export const CALL_OUTCOMES = ["talked", "no_answer", "registered", "not_relevant"];

const OUTCOME_SUMMARY = {
  talked: "שיחה: דיברנו",
  no_answer: "שיחה: לא ענה",
  registered: "נרשם",
  not_relevant: "לא רלוונטי",
};

/** Lead patch after you logged how a call went. */
export function planAfterCall(lead, outcome, now = new Date()) {
  const keepsStage = lead.status === "registering" || lead.status === "registered";
  const base = {
    last_contact_at: now,
    last_contact_summary: OUTCOME_SUMMARY[outcome],
    // The call took place (or was attempted), so it no longer sits on today's calls.
    call_time: null,
    call_time_raw: null,
  };

  switch (outcome) {
    case "talked":
      return {
        ...base,
        status: keepsStage ? lead.status : "follow_up",
        no_answer_count: 0,
        next_action_at: lead.status === "registered" ? null : addDays(now, FOLLOW_UP_DAYS.afterTalk),
      };
    case "no_answer": {
      const misses = (lead.no_answer_count ?? 0) + 1;
      return {
        ...base,
        status: keepsStage ? lead.status : "no_answer",
        no_answer_count: misses,
        last_contact_summary: misses > 1 ? `שיחה: לא ענה (${misses} פעמים)` : base.last_contact_summary,
        next_action_at: addDays(
          now,
          misses >= NO_ANSWER_LIMIT ? FOLLOW_UP_DAYS.afterRepeatedNoAnswer : FOLLOW_UP_DAYS.afterNoAnswer,
        ),
      };
    }
    case "registered":
    case "not_relevant":
      return { ...base, status: outcome, no_answer_count: 0, next_action_at: null };
    default:
      throw new Error(`Unknown call outcome: ${outcome}`);
  }
}

/** Start of the day after `now`, on the business clock. */
export function startOfToday(timeZone, now = new Date()) {
  const t = todayIn(timeZone, now);
  return zonedToUtc(t.year, t.month, t.day, 0, 0, timeZone);
}

export function endOfToday(timeZone, now = new Date()) {
  const t = todayIn(timeZone, now);
  return zonedToUtc(t.year, t.month, t.day + 1, 0, 0, timeZone);
}

/** A lead that wrote in or was created this recently still counts as fresh. */
export const FRESH_DAYS = 14;

/**
 * Splits open leads into what needs doing today.
 *  calls  - calls scheduled for today (or already overdue)
 *  fresh  - left a number recently and you never contacted them
 *  due    - you contacted them and it is time to follow up
 *  stale  - never contacted and older than FRESH_DAYS (usually leads from
 *           before contact logging existed); shown folded away
 */
export function bucketToday(leads, timeZone, now = new Date()) {
  const end = endOfToday(timeZone, now).getTime();
  const freshSince = now.getTime() - FRESH_DAYS * DAY_MS;
  const time = (iso) => (iso ? new Date(iso).getTime() : null);
  /** The latest sign of life: leaving the number or writing again. */
  const activity = (lead) => Math.max(time(lead.created_at) ?? 0, time(lead.last_inbound_at) ?? 0);

  const buckets = { calls: [], fresh: [], due: [], stale: [] };
  let later = 0;

  for (const lead of leads) {
    if (!lead.phone || isClosed(lead.status)) continue;

    const callAt = time(lead.call_time);
    if (lead.status === "call_scheduled" && callAt !== null && callAt < end) {
      buckets.calls.push(lead);
    } else if (!lead.last_contact_at) {
      (activity(lead) >= freshSince ? buckets.fresh : buckets.stale).push(lead);
    } else if (time(lead.next_action_at) !== null && time(lead.next_action_at) < end) {
      buckets.due.push(lead);
    } else {
      later += 1;
    }
  }

  buckets.calls.sort((a, b) => time(a.call_time) - time(b.call_time));
  // Whoever wrote most recently is the warmest, so they come first.
  buckets.fresh.sort((a, b) => activity(b) - activity(a));
  buckets.due.sort((a, b) => time(a.next_action_at) - time(b.next_action_at));
  buckets.stale.sort((a, b) => activity(b) - activity(a));

  return { ...buckets, later };
}
