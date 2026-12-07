import { useRef, useState } from "react";
import { formatRelative, formatTime } from "../lib/datetime.js";
import Icon from "./Icon.jsx";

const leadTitle = (lead) => lead.name || (lead.ig_username ? `@${lead.ig_username}` : `ליד #${lead.id}`);

/** How far a row travels before letting go commits the action. */
const SWIPE_COMMIT = 84;
const SWIPE_HINT_KEY = "emp.swipeHintSeen";
const PULL_COMMIT = 64;

/**
 * What the row says: when (on the name line) and one line of substance under
 * it. For new leads that is their own last message, which tells you what they
 * want; for follow-ups it is what you did last.
 */
function rowText(lead, kind, timezone) {
  if (kind === "calls") {
    return { when: formatTime(lead.call_time, timezone), text: lead.last_inbound_preview ? `"${lead.last_inbound_preview}"` : "שיחה מתוכננת" };
  }
  if (kind === "fresh" || kind === "stale") {
    // An old number that wrote again is "fresh" because of the new message, so say that.
    const wroteAgain = lead.last_inbound_at && Date.parse(lead.last_inbound_at) - Date.parse(lead.created_at) > 86_400_000;
    const when = formatRelative(wroteAgain ? lead.last_inbound_at : lead.created_at);
    if (lead.last_inbound_preview) return { when, text: `"${lead.last_inbound_preview}"`, quote: true };
    return { when, text: wroteAgain ? "כתב שוב" : "השאיר מספר" };
  }
  // "נשלחה הודעה: X" is long for one line; the template name alone says it.
  const summary = (lead.last_contact_summary ?? "פנייה").replace(/^נשלחה הודעה: /, "שלחת ");
  return { when: formatRelative(lead.last_contact_at), text: summary };
}

/** New leads get a message first; calls and follow-ups get the phone. */
const primaryAction = (kind) => (kind === "fresh" || kind === "stale" ? "whatsapp" : "call");

const buzz = () => { try { navigator.vibrate?.(8); } catch { /* not supported */ } };

/**
 * A row you can swipe: right logs a call, left pushes it to tomorrow.
 * Vertical scrolling stays native (touch-action: pan-y); a horizontal drag
 * only takes over once it is clearly sideways.
 */
function LeadRow({ lead, kind, timezone, actions, onSwiped }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null);
  const swiped = useRef(false);

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId, axis: null, armed: false };
  };

  const onPointerMove = (event) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    const mx = event.clientX - d.x;
    const my = event.clientY - d.y;
    if (!d.axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      d.axis = Math.abs(mx) > Math.abs(my) * 1.3 ? "x" : "y";
      if (d.axis === "x") {
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
      }
    }
    if (d.axis !== "x") return;
    // Resistance past the commit point, so it feels like a detent.
    const limited = Math.abs(mx) > SWIPE_COMMIT ? Math.sign(mx) * (SWIPE_COMMIT + (Math.abs(mx) - SWIPE_COMMIT) * 0.25) : mx;
    const armed = Math.abs(mx) >= SWIPE_COMMIT;
    if (armed !== d.armed) { d.armed = armed; if (armed) buzz(); }
    d.mx = mx;
    setDx(limited);
  };

  const finish = (event) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.axis !== "x") return;
    swiped.current = true;
    setDragging(false);
    setDx(0);
    if (event.type === "pointercancel" || !d.armed) return;
    onSwiped();
    if (d.mx > 0) actions.logCall(lead);
    else actions.snooze(lead, 1);
  };

  // A drag must not also count as a tap on whatever was under the finger.
  const onClickCapture = (event) => {
    if (!swiped.current) return;
    swiped.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const armed = Math.abs(dx) >= SWIPE_COMMIT;
  const { when, text, quote } = rowText(lead, kind, timezone);

  return (
    <li className={`today-row-wrap${dragging ? " is-dragging" : ""}`}>
      <div className={`swipe-under swipe-under--call${dx > 0 ? " is-shown" : ""}${armed && dx > 0 ? " is-armed" : ""}`} aria-hidden="true">
        <Icon name="phoneLog" /><span>תעד שיחה</span>
      </div>
      <div className={`swipe-under swipe-under--later${dx < 0 ? " is-shown" : ""}${armed && dx < 0 ? " is-armed" : ""}`} aria-hidden="true">
        <span>מחר</span><Icon name="clock" />
      </div>
      <div
        className="today-row"
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClickCapture={onClickCapture}
      >
        <button type="button" className="today-row__main" onClick={() => actions.details(lead)}>
          <span className="today-row__top"><strong>{leadTitle(lead)}</strong><time>{when}</time></span>
          <span className={quote ? "today-row__quote" : undefined} dir="auto">{text}</span>
        </button>
        {primaryAction(kind) === "whatsapp" ? (
          <button type="button" className="round-btn round-btn--wa" aria-label={`וואטסאפ ל${leadTitle(lead)}`} onClick={() => actions.whatsapp(lead)}>
            <Icon name="chat" />
          </button>
        ) : (
          <a className="round-btn round-btn--call" href={lead.tel_url} aria-label={`חייג ל${leadTitle(lead)}`} onClick={() => actions.call(lead)}>
            <Icon name="phone" />
          </a>
        )}
      </div>
    </li>
  );
}

function Section({ title, leads, kind, timezone, actions, onSwiped }) {
  if (leads.length === 0) return null;
  return (
    <section className={`today-section today-section--${kind}`}>
      <h2>
        {title}<span>{leads.length}</span>
        {kind === "fresh" && leads.length > 1 ? (
          <button type="button" className="today-queue" onClick={() => actions.queue(leads)}>
            <Icon name="chat" size={15} />שלח לכולם ברצף
          </button>
        ) : null}
      </h2>
      <ul className="today-list">
        {leads.map((lead) => <LeadRow key={lead.id} lead={lead} kind={kind} timezone={timezone} actions={actions} onSwiped={onSwiped} />)}
      </ul>
    </section>
  );
}

function Skeleton() {
  return (
    <section className="today-section" aria-label="טוען">
      <div className="skeleton skeleton--label" />
      <ul className="today-list">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="today-row today-row--skeleton">
            <div><div className="skeleton skeleton--name" /><div className="skeleton skeleton--line" /></div>
            <div className="skeleton skeleton--round" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Pull down at the top of the list to reload, the way phone apps do. */
function usePullToRefresh(onRefresh) {
  const [pull, setPull] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const start = useRef(null);

  const handlers = {
    onTouchStart: (event) => {
      start.current = event.currentTarget.scrollTop <= 0 && !spinning ? event.touches[0].clientY : null;
    },
    onTouchMove: (event) => {
      if (start.current === null) return;
      const dy = event.touches[0].clientY - start.current;
      if (dy <= 0 || event.currentTarget.scrollTop > 0) { setPull(0); return; }
      setPull(Math.min(dy * 0.45, 90));
    },
    onTouchEnd: async () => {
      if (start.current === null) return;
      start.current = null;
      if (pull < PULL_COMMIT) { setPull(0); return; }
      setSpinning(true);
      setPull(PULL_COMMIT);
      try { await onRefresh(); } finally { setSpinning(false); setPull(0); }
    },
  };

  return { pull, spinning, handlers };
}

export default function TodayView({ today, timezone, actions, onAddLead, onRefresh }) {
  const open = today ? today.calls.length + today.fresh.length + today.due.length : 0;
  const { pull, spinning, handlers } = usePullToRefresh(onRefresh);
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem(SWIPE_HINT_KEY); } catch { return false; } });
  const onSwiped = () => {
    if (!hint) return;
    setHint(false);
    try { localStorage.setItem(SWIPE_HINT_KEY, "1"); } catch { /* private mode */ }
  };

  return (
    <main className="today" {...handlers}>
      <div className={`pull${spinning ? " is-spinning" : ""}`} style={{ height: pull }} aria-hidden={!pull}>
        <span className="pull__icon" style={{ transform: `rotate(${pull * 4}deg)`, opacity: Math.min(pull / PULL_COMMIT, 1) }} />
      </div>

      <header className="today__head">
        <h1>היום</h1>
        {today ? (
          <p>
            {open === 0 ? "הכל מטופל" : open === 1 ? "ליד אחד מחכה" : `${open} מחכים`}
            {today.handledToday ? <b className="today__done"> · טיפלת ב-{today.handledToday} היום</b> : today.later ? ` · ${today.later} בהמשך` : ""}
          </p>
        ) : null}
        {/* Leads arrive by themselves; adding one by hand is rare, so it waits up here instead of covering the list. */}
        <button type="button" className="today__add" onClick={onAddLead} aria-label="ליד חדש">
          <Icon name="plus" size={18} />ליד
        </button>
      </header>

      {!today ? <Skeleton /> : (
        <>
          {hint && open > 0 ? (
            <p className="swipe-hint">
              <span>טיפ: החלק שורה ימינה כדי לתעד שיחה, שמאלה כדי לדחות למחר.</span>
              <button type="button" onClick={onSwiped} aria-label="הבנתי"><Icon name="close" size={16} /></button>
            </p>
          ) : null}

          <Section title="שיחות להיום" leads={today.calls} kind="calls" timezone={timezone} actions={actions} onSwiped={onSwiped} />
          <Section title="חדשים" leads={today.fresh} kind="fresh" timezone={timezone} actions={actions} onSwiped={onSwiped} />
          <Section title="לחזור אליהם" leads={today.due} kind="due" timezone={timezone} actions={actions} onSwiped={onSwiped} />

          {open === 0 ? (
            <div className="today-empty">
              <Icon name="checkCircle" size={28} />
              <p>אין משהו שמחכה לך עכשיו</p>
            </div>
          ) : null}

          {today.stale.length > 0 ? (
            <details className="today-stale today-section--stale">
              <summary>ישנים בלי תיעוד<span>{today.stale.length}</span></summary>
              <p>מלפני שהתחלת לתעד. סמן מה קרה עם כל אחד והוא ייצא מכאן.</p>
              <ul className="today-list">
                {today.stale.map((lead) => <LeadRow key={lead.id} lead={lead} kind="stale" timezone={timezone} actions={actions} onSwiped={onSwiped} />)}
              </ul>
            </details>
          ) : null}
        </>
      )}

    </main>
  );
}
