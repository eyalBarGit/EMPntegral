import { useEffect, useMemo, useState } from "react";
import {
  fillTemplate,
  firstName,
  manualVariables,
  nameValues,
  whatsappUrl,
} from "../lib/templates.js";
import Sheet from "./Sheet.jsx";

const leadTitle = (lead) => lead.name || (lead.ig_username ? `@${lead.ig_username}` : `ליד #${lead.id}`);

/** Which category to open on: a first message for new numbers, follow-up otherwise. */
function suggestedCategory(lead, categories) {
  const pick = (pattern) => categories.find((c) => pattern.test(c.name))?.id;
  if (!lead.last_contact_at) return pick(/מתעניין|חדש/) ?? "";
  if (lead.status === "registering") return pick(/הרשמה/) ?? "";
  return pick(/מעקב/) ?? "";
}

/**
 * Pick a template, and WhatsApp opens with the message ready. The send itself
 * happens in WhatsApp; this records what was sent and when to come back.
 */
export default function WhatsAppSheet({ lead, catalog, onReload, onSent, onClose, queue }) {
  const categories = catalog?.categories ?? [];
  const templates = catalog?.templates ?? [];
  const [category, setCategory] = useState(() => suggestedCategory(lead, categories));
  const [name, setName] = useState(() => firstName(lead));
  const [chosen, setChosen] = useState(null);
  const [extra, setExtra] = useState({});
  const [text, setText] = useState("");

  // The catalog may arrive after the sheet opened.
  useEffect(() => {
    if (categories.length && category === "") setCategory(suggestedCategory(lead, categories));
  }, [categories.length]);

  // Favourites first, the rest in the order set in the templates app.
  const visible = useMemo(() => {
    const list = category ? templates.filter((t) => t.categoryId === category) : templates;
    return [...list.filter((t) => t.isFavorite), ...list.filter((t) => !t.isFavorite)];
  }, [templates, category]);

  const fill = (template, values = extra) => fillTemplate(template.content, { ...nameValues(name.trim()), ...values });

  const send = (template, body) => {
    // Open first, synchronously, so the phone treats it as a direct tap.
    window.open(whatsappUrl(lead.phone, body), "_blank", "noopener");
    onSent({ template, body, name: name.trim() });
  };

  const choose = (template) => {
    const missing = manualVariables(template.content);
    if (missing.length === 0) {
      send(template, fill(template));
      return;
    }
    setChosen(template);
    setExtra({});
    setText(fill(template, {}));
  };

  /** In a run through the list: where you are, and a way past this one. */
  const queueBar = queue ? (
    <div className="queue-bar">
      <span>{queue.position} מתוך {queue.total}</span>
      <div className="queue-bar__track"><i style={{ width: `${(queue.position / queue.total) * 100}%` }} /></div>
      <button type="button" className="btn btn--ghost" onClick={queue.onSkip}>דלג</button>
    </div>
  ) : null;

  if (chosen) {
    const missing = manualVariables(chosen.content);
    const ready = !/\{[^{}]*\}/.test(text);
    return (
      <Sheet
        title={chosen.title}
        subtitle={`ל${leadTitle(lead)}`}
        onClose={onClose}
        footer={<>
          <button type="button" className="btn btn--ghost" onClick={() => setChosen(null)}>חזרה</button>
          <button type="button" className="btn btn--primary btn--big" disabled={!text.trim()} onClick={() => send(chosen, text)}>
            {ready ? "פתח בוואטסאפ" : "פתח בכל זאת"}
          </button>
        </>}
      >
        <div className="sheet-fields">
          {missing.map((variable, index) => (
            <label key={variable}>
              {variable}
              <input
                className="input input--big"
                autoFocus={index === 0}
                value={extra[variable] ?? ""}
                onChange={(event) => {
                  const next = { ...extra, [variable]: event.target.value };
                  setExtra(next);
                  setText(fill(chosen, next));
                }}
              />
            </label>
          ))}
          <label>
            ההודעה
            <textarea className="input" rows={6} dir="auto" value={text} onChange={(event) => setText(event.target.value)} />
          </label>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      title="וואטסאפ"
      subtitle={`${leadTitle(lead)} · ${lead.phone_display ?? ""}`}
      onClose={onClose}
      footer={<button type="button" className="btn btn--ghost" onClick={() => { window.open(whatsappUrl(lead.phone), "_blank", "noopener"); onSent({ template: null }); }}>פתח צ'אט בלי תבנית</button>}
      bodyClassName="sheet__body--pinned"
    >
      {queueBar}
      <label className="sheet-name">
        שם בהודעה
        <input className="input input--big" value={name} onChange={(event) => setName(event.target.value)} placeholder="שם פרטי" />
      </label>

      {!catalog ? <p className="empty">טוען תבניות…</p> : !catalog.configured ? (
        <p className="sheet-note">התבניות עדיין לא מחוברות. אפשר לפתוח צ'אט רגיל למטה, והפנייה תתועד.</p>
      ) : catalog.error && templates.length === 0 ? (
        <p className="sheet-note">לא הצלחתי לטעון את התבניות. <button type="button" className="rule-action" onClick={onReload}>נסה שוב</button></p>
      ) : (
        <>
          <div className="sheet-chips" role="tablist">
            <button type="button" aria-pressed={category === ""} onClick={() => setCategory("")}>הכל</button>
            {categories.filter((c) => templates.some((t) => t.categoryId === c.id)).map((c) => (
              <button type="button" key={c.id} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.name}</button>
            ))}
          </div>
          <ul className="template-list">
            {visible.map((template) => (
              <li key={template.id}>
                <button type="button" onClick={() => choose(template)}>
                  <strong>{template.title}</strong>
                  <span dir="auto">{fill(template)}</span>
                </button>
              </li>
            ))}
            {visible.length === 0 ? <li className="empty">אין תבניות בקטגוריה הזו</li> : null}
          </ul>
        </>
      )}
    </Sheet>
  );
}
