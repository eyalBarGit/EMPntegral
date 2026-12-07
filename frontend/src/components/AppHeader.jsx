import { useEffect, useRef } from "react";
import Icon from "./Icon.jsx";
import InstallApp from "./InstallApp.jsx";

const CHANNELS = [
  ["instagram", "Instagram"],
  ["whatsapp", "WhatsApp"],
  ["telegram", "Telegram"],
  ["templates", "תבניות וואטסאפ"],
];

const PAGES = [["today", "היום"], ["crm", "לידים"], ["messages", "הודעות"], ["automations", "אוטומציות"]];

/**
 * One row: who you are and where you can go on the start side; the one switch
 * that matters on the end side, and everything occasional behind ⋯.
 */
export default function AppHeader({ meta, refreshing, onRefresh, onLogout, onToggleAutomation, automationBusy, page, onNavigate }) {
  // Read through optional access rather than trusting the response shape: a
  // half-loaded or unexpected /api/meta reply must not take the whole app down.
  const channels = meta?.channels;
  const automationOn = meta?.automationEnabled === true;
  const menu = useRef(null);

  // A <details> menu stays open until told otherwise: close it on any outside click.
  useEffect(() => {
    const onDown = (event) => { if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false; };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);
  const closeMenu = (run) => () => { if (menu.current) menu.current.open = false; run(); };

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <div className="topbar__brand">
          <img className="brand-logo brand-logo--nav" src="/emp-logo.png" alt="EMP School" />
          <strong>EMPntegral</strong>
        </div>

        <nav className="primary-nav" aria-label="ניווט ראשי">
          {PAGES.map(([value, label]) => (
            <button type="button" key={value} aria-current={page === value ? "page" : undefined} onClick={() => onNavigate(value)}>{label}</button>
          ))}
        </nav>

        <div className="topbar__end">
          {meta?.failedWebhooks > 0 ? (
            <span className="topbar__alert" role="status"><i />{meta.failedWebhooks} לבדיקה</span>
          ) : null}

          <button
            type="button"
            role="switch"
            aria-checked={automationOn}
            className={`auto-switch${automationOn ? " is-on" : ""}`}
            disabled={!meta || automationBusy}
            onClick={onToggleAutomation}
            title="כשהמענה כבוי, הודעות ולידים ממשיכים להישמר. הפעלה חלה על הודעות חדשות בלבד."
          >
            <span>{automationBusy ? "שומר…" : "מענה אוטומטי"}</span>
            <i className="auto-switch__track"><i /></i>
          </button>

          <details className="topbar-menu" ref={menu}>
            <summary aria-label="עוד"><Icon name="more" /></summary>
            <div className="topbar-menu__panel">
              <p className="topbar-menu__label">חיבורים</p>
              {channels ? CHANNELS.map(([key, label]) => (
                <span
                  key={key}
                  className={`topbar-menu__channel ${channels[key] ? "is-on" : "is-off"}`}
                  title={channels[key] ? `${label}: פרטי חיבור שמורים; זמינות החיבור לא נבדקה` : `${label} לא מוגדר`}
                >
                  <i />{label}<small>{channels[key] ? "מוגדר" : "לא מוגדר"}</small>
                </span>
              )) : null}
              <hr />
              <InstallApp />
              <button type="button" className="topbar-menu__item" onClick={closeMenu(onRefresh)} disabled={refreshing}>
                {refreshing ? "מרענן…" : "רענן עכשיו"}
              </button>
              <button type="button" className="topbar-menu__item" onClick={closeMenu(onLogout)}>יציאה</button>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
