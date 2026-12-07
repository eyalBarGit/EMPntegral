import { useState } from "react";
import Sheet from "./Sheet.jsx";

/** Someone who called or wrote outside Instagram: name and number, nothing else. */
export default function AddLeadSheet({ onCreate, onClose, busy }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");

  const pasteNumber = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const match = /\+?\d[\d\s\-().]{7,}\d/.exec(text);
      if (match) setPhone(match[0]);
    } catch { /* Clipboard access refused: typing still works. */ }
  };

  return (
    <Sheet
      title="ליד חדש"
      onClose={onClose}
      footer={<button type="submit" form="add-lead" className="btn btn--primary btn--big" disabled={busy || !phone.trim()}>שמור</button>}
    >
      <form id="add-lead" className="sheet-fields" onSubmit={(event) => { event.preventDefault(); if (phone.trim()) onCreate({ name: name.trim(), phone: phone.trim(), notes: notes.trim() }); }}>
        <label>
          טלפון
          <span className="input-row">
            <input className="input input--big" type="tel" inputMode="tel" dir="ltr" autoFocus value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="050-000-0000" />
            {navigator.clipboard?.readText ? <button type="button" className="btn" onClick={pasteNumber}>הדבק</button> : null}
          </span>
        </label>
        <label>
          שם
          <input className="input input--big" value={name} onChange={(event) => setName(event.target.value)} placeholder="לא חובה" />
        </label>
        <label>
          מאיפה הגיע / הערה
          <input className="input input--big" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="למשל: פנייה מהאתר" />
        </label>
      </form>
    </Sheet>
  );
}
