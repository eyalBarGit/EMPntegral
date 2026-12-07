import { useState } from "react";
import { formatDateTime, formatRelative } from "../lib/datetime.js";
import Icon from "./Icon.jsx";
import Sheet from "./Sheet.jsx";
import StatusPill from "./StatusPill.jsx";

const leadTitle = (lead) => lead.name || (lead.ig_username ? `@${lead.ig_username}` : `ליד #${lead.id}`);

/**
 * Everything about a lead from the today list, without leaving it: what
 * happened last, the note, and every follow-up action one tap away.
 */
export default function LeadSheet({ lead, timezone, busy, onWhatsApp, onCall, onLogCall, onSnooze, onSaveNotes, onOpenFull, onClose }) {
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState(lead.notes ?? "");

  return (
    <Sheet title={leadTitle(lead)} subtitle={lead.phone_display} onClose={onClose}>
      <div className="lead-sheet__facts">
        <StatusPill status={lead.status} label={lead.status_label} />
        <span>
          {lead.last_contact_at ? `${lead.last_contact_summary} · ${formatRelative(lead.last_contact_at)}` : "עוד לא פנית"}
        </span>
        {lead.next_action_at ? <span className="lead-sheet__next">לחזור {formatDateTime(lead.next_action_at, timezone).slice(0, 5)}</span> : null}
      </div>

      <div className="lead-sheet__primary">
        <button type="button" className="btn btn--wa btn--big" onClick={() => onWhatsApp(lead)}><Icon name="chat" />וואטסאפ</button>
        <a className="btn btn--big" href={lead.tel_url} onClick={() => onCall(lead)}><Icon name="phone" />חייג</a>
      </div>

      {editing ? (
        <div className="lead-sheet__note-edit">
          <textarea className="input" rows={3} dir="auto" autoFocus maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="מה חשוב לזכור עליו?" />
          <div>
            <button type="button" className="btn btn--ghost" onClick={() => { setNotes(lead.notes ?? ""); setEditing(false); }}>ביטול</button>
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => onSaveNotes(notes.trim())}>שמור</button>
          </div>
        </div>
      ) : (
        <button type="button" className="lead-sheet__note" onClick={() => setEditing(true)}>
          <Icon name="note" size={18} />
          <span dir="auto">{lead.notes || "הוסף הערה"}</span>
        </button>
      )}

      <ul className="action-list">
        <li><button type="button" disabled={busy} onClick={onLogCall}><Icon name="phoneLog" />תעד שיחה שכבר הייתה</button></li>
        <li><button type="button" disabled={busy} onClick={() => onSnooze(1)}><Icon name="clock" />לא היום, תזכיר מחר</button></li>
        <li><button type="button" disabled={busy} onClick={() => onSnooze(7)}><Icon name="calendar" />תזכיר בעוד שבוע</button></li>
        <li><button type="button" onClick={onOpenFull}><Icon name="thread" />כל השיחה והפרטים<Icon name="forward" size={16} className="action-list__go" /></button></li>
      </ul>
    </Sheet>
  );
}
