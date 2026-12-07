import { useState } from "react";
import Sheet from "./Sheet.jsx";

const OUTCOMES = [
  ["talked", "דיברנו", "outcome--good"],
  ["no_answer", "לא ענה", "outcome--wait"],
  ["registered", "נרשם", "outcome--done"],
  ["not_relevant", "לא רלוונטי", "outcome--muted"],
];

/** One question after a call. Tapping an answer is the whole log. */
export default function CallSheet({ lead, onDone, onClose, busy }) {
  const [note, setNote] = useState("");
  const title = lead.name || (lead.ig_username ? `@${lead.ig_username}` : `ליד #${lead.id}`);

  return (
    <Sheet title={`איך הייתה השיחה עם ${title}?`} subtitle={lead.phone_display} onClose={onClose}>
      <label className="sheet-name">
        <span>הערה קצרה <span className="muted">(לא חובה)</span></span>
        <input className="input input--big" value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} placeholder="למשל: מתעניין במסלול הפקה" />
      </label>
      <div className="outcome-grid">
        {OUTCOMES.map(([value, label, tone]) => (
          <button key={value} type="button" className={`outcome ${tone}`} disabled={busy} onClick={() => onDone(value, note.trim())}>
            {label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
