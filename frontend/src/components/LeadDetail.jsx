import { useEffect, useRef, useState } from "react";
import { formatDateTime, formatRelative, fromLocalInput, toLocalInput } from "../lib/datetime.js";
import Conversation from "./Conversation.jsx";
import Icon from "./Icon.jsx";

/** Runs a menu choice and folds the menu away. */
const fromMenu = (action) => (event) => {
  event.currentTarget.closest("details")?.removeAttribute("open");
  action();
};


const EVENT_LABEL = {
  comment_automation_sent: "נשלחו תגובה לריל והודעה פרטית",
  comment_automation_failed: "שליחת תגובה לריל או הודעה פרטית נכשלה",
  lead_created: "ליד נוצר",
  welcome_sent: "הודעת פתיחה נשלחה",
  phone_captured: "מספר טלפון נקלט",
  duplicate_phone: "מספר כפול",
  whatsapp_sent: "WhatsApp נשלח",
  whatsapp_not_sent: "WhatsApp לא נשלח",
  instagram_send_failed: "שליחה באינסטגרם נכשלה",
  lead_available: "הליד פנוי לשיחה",
  lead_unavailable: "הליד לא פנוי",
  call_scheduled: "נקבעה שיחה",
  call_reminder_sent: "נשלחה תזכורת",
  needs_human: "דורש טיפול אנושי",
  automation_paused: "אוטומציה הושהתה",
  automation_resumed: "אוטומציה חודשה",
  automation_skipped: "אוטומציה דילגה",
  status_changed_manually: "שינוי סטטוס ידני",
  status_changed_by_contact: "סטטוס עודכן לפי הפנייה",
  contact_template: "נשלחה תבנית בוואטסאפ",
  contact_message: "נפתח צ'אט וואטסאפ",
  contact_call: "תועדה שיחה",
  snoozed: "נדחה למועד מאוחר יותר",
  contact_undone: "פעולה בוטלה",
  lead_created_manually: "ליד נוסף ידנית",
  instagram_non_text: "התקבלה הודעה שאינה טקסט",
};


function useDraft(leadId, field, fallback) {
  const key = "emp-draft:" + leadId + ":" + field;
  const [value, setValue] = useState(() => {
    try { return sessionStorage.getItem(key) ?? fallback; } catch { return fallback; }
  });
  useEffect(() => {
    try { if (value === fallback) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value); } catch { /* Draft still remains in this view. */ }
  }, [key, value, fallback]);
  return [value, setValue];
}
const SOURCE = { instagram_dm: "הודעה באינסטגרם", instagram_ad: "מודעת אינסטגרם", instagram_reel: "תגובה לריל", manual: "נוסף ידנית" };

export default function LeadDetail({ detail, statuses, timezone, onPatch, onAddNote, onClose, onWhatsApp, onCall, busy, crm = false }) {
  const { lead, messages, events } = detail;
  const [notes, setNotes] = useDraft(lead.id, "notes", lead.notes ?? "");
  const [callTime, setCallTime] = useDraft(lead.id, "call", toLocalInput(lead.call_time, timezone));
  const [note, setNote] = useDraft(lead.id, "manual", "");
  const [panel, setPanel] = useState(null);
  const [seenCount, setSeenCount] = useState(messages.length);
  const scroller = useRef(null);
  const newCount = Math.max(0, messages.length - seenCount);
  const title = lead.name || (lead.ig_username ? "@" + lead.ig_username : "ליד #" + lead.id);
  const notesDirty = notes !== (lead.notes ?? "");
  const toggle = name => setPanel(current => current === name ? null : name);
  const saveNotes = async () => { if (await onPatch({ notes })) setPanel(null); };
  const saveCall = async () => {
    const value = fromLocalInput(callTime, timezone);
    if (!value) return;
    if (await onPatch({ call_time: value, status: "call_scheduled" })) setPanel(null);
  };
  return <section className="panel panel--detail lead-workspace">
    <header className="lead-header">
      <div className="lead-header__identity">
        <button type="button" className="icon-btn detail__back" onClick={onClose} aria-label="חזרה"><Icon name="back" size={22} /></button>
        <div><h2>{title}</h2><div className="lead-header__meta">
          {lead.ig_username && <a className="link" href={"https://instagram.com/" + lead.ig_username} target="_blank" rel="noreferrer" dir="ltr">@{lead.ig_username}</a>}
          <span>{SOURCE[lead.source] ?? lead.source}</span>
          {lead.phone ? <a className="link" href={lead.tel_url} dir="ltr">{lead.phone_display}</a> : crm ? <span>ממתין למספר טלפון</span> : null}
        </div></div>
        {crm && <label className="lead-header__status"><span className="sr-only">סטטוס הפנייה</span><select className="input" value={lead.status} disabled={busy} onChange={event => onPatch({ status: event.target.value })}>{statuses.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>}
      </div>
      <div className="lead-toolbar">
        {crm && lead.phone && <button type="button" className="btn btn--wa btn--sm" onClick={() => onWhatsApp(lead)}><Icon name="chat" size={17} />וואטסאפ</button>}
        {crm && lead.tel_url && <a className="btn btn--sm" href={lead.tel_url} onClick={() => onCall(lead)}><Icon name="phone" size={17} />חייג</a>}
        {crm && lead.phone && <button type="button" className="btn btn--ghost btn--sm" onClick={() => onCall(lead)}><Icon name="phoneLog" size={17} />תעד שיחה</button>}
        {!crm && <button type="button" className="btn btn--sm btn--ghost" disabled={busy} onClick={() => onPatch({ automation_paused: !lead.automation_paused })}>{lead.automation_paused ? "חדש מענה לאיש הקשר" : "השהה מענה לאיש הקשר"}</button>}
        {crm && <details className="lead-menu"><summary className="btn btn--sm btn--ghost" aria-label="פעולות נוספות"><Icon name="more" size={18} /></summary><div>
          <button type="button" onClick={fromMenu(() => toggle("call"))}>{lead.call_time ? "שנה מועד שיחה" : "קבע מועד לשיחה"}</button>
          <button type="button" onClick={fromMenu(() => toggle("notes"))}>{lead.notes ? "ערוך הערה" : "הוסף הערה"}{notesDirty ? " · טיוטה" : ""}</button>
          <button type="button" disabled={busy || lead.status === "registered"} onClick={fromMenu(() => onPatch({ status: "registered" }))}>סמן כנרשם</button>
          <button type="button" disabled={busy || lead.status === "not_relevant"} onClick={fromMenu(() => onPatch({ status: "not_relevant" }))}>סמן כלא רלוונטי</button>
          <button type="button" onClick={fromMenu(() => toggle("manual"))}>תעד הודעה שנשלחה מחוץ למערכת</button>
          <button type="button" disabled={busy} onClick={fromMenu(() => onPatch({ automation_paused: !lead.automation_paused }))}>{lead.automation_paused ? "חדש אוטומציה לליד" : "העבר לטיפול ידני"}</button>
        </div></details>}
        {lead.automation_paused && <span className="tag tag--paused">טיפול ידני</span>}
      </div>
      {crm && <p className="lead-contact"><span>{lead.last_contact_at ? `${lead.last_contact_summary} · ${formatRelative(lead.last_contact_at)}` : "עוד לא פנית"}</span>{lead.next_action_at ? <b>לחזור {formatDateTime(lead.next_action_at, timezone).slice(0, 5)}</b> : null}</p>}
      {crm && (lead.call_time || lead.notes) && <div className="lead-summary">
        {lead.call_time && <button type="button" onClick={() => toggle("call")}>שיחה: {formatDateTime(lead.call_time, timezone)}</button>}
        {lead.notes && <button type="button" onClick={() => toggle("notes")} title={lead.notes}>הערה: {lead.notes.slice(0, 100)}{lead.notes.length > 100 ? "…" : ""}</button>}
      </div>}
    </header>
    <div className="lead-content" ref={scroller} onScroll={() => { const node = scroller.current; if (node && node.scrollHeight - node.scrollTop - node.clientHeight < 40) setSeenCount(messages.length); }}>
      {crm && panel === "notes" && <section className="lead-inline-editor"><label>הערות לפנייה<textarea className="input" rows={3} maxLength={5000} value={notes} onChange={event => setNotes(event.target.value)} placeholder="מה חשוב לזכור להמשך הטיפול?" /></label><div><span className="muted">הטיוטה נשמרת במעבר בין לידים בחלון הזה.</span><button type="button" className="btn btn--primary btn--sm" disabled={busy || !notesDirty} onClick={saveNotes}>שמור הערה</button></div></section>}
      {crm && panel === "call" && <section className="lead-inline-editor"><label>מועד השיחה<input className="input" type="datetime-local" value={callTime} onChange={event => setCallTime(event.target.value)} /></label><div><button type="button" className="btn btn--primary btn--sm" disabled={busy || !callTime} onClick={saveCall}>שמור מועד</button>{lead.call_time && <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={async () => { if (await onPatch({ call_time: null, call_time_raw: null, status: lead.status === "call_scheduled" ? "follow_up" : lead.status })) { setCallTime(""); setPanel(null); } }}>בטל שיחה</button>}</div></section>}
      {crm && panel === "manual" && <form className="lead-inline-editor" onSubmit={async event => { event.preventDefault(); if (note.trim() && await onAddNote(note.trim())) { setNote(""); setPanel(null); } }}><label>תיעוד פנימי של הודעה<input className="input" value={note} maxLength={4000} onChange={event => setNote(event.target.value)} /></label><div><span className="muted">התיעוד לא שולח הודעה ללקוח.</span><button className="btn btn--primary btn--sm" disabled={busy || !note.trim()}>הוסף לתיעוד</button></div></form>}
      <div className="conversation-heading"><h3>השיחה</h3><span>{messages.length} הודעות</span></div>
      <Conversation messages={messages} timezone={timezone} />
      <details className="timeline"><summary>פרטי פנייה ויומן אירועים</summary><p className="muted">נוצרה ב־{formatDateTime(lead.created_at, timezone)}</p><ul>{events.map(event => <li key={event.id}><span className="timeline__time">{formatDateTime(event.created_at, timezone)}</span><span>{EVENT_LABEL[event.type] ?? event.type}{event.data?.reason ? " · " + event.data.reason : ""}</span></li>)}</ul></details>
      {newCount > 0 && <button type="button" className="new-messages btn btn--primary btn--sm" onClick={() => { const node = scroller.current; if (node) node.scrollTop = node.scrollHeight; setSeenCount(messages.length); }}>{newCount} הודעות חדשות ↓</button>}
    </div>
  </section>;
}
