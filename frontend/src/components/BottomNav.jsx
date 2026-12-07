import Icon from "./Icon.jsx";

const TABS = [
  ["today", "היום", "today"],
  ["crm", "לידים", "users"],
  ["messages", "הודעות", "inbox"],
  ["automations", "אוטומציות", "zap"],
];

/** Phone navigation: within thumb reach, and it frees the top of the screen. */
export default function BottomNav({ page, onNavigate, badges = {} }) {
  return (
    <nav className="bottom-nav" aria-label="ניווט ראשי">
      {TABS.map(([value, label, icon]) => (
        <button type="button" key={value} aria-current={page === value ? "page" : undefined} onClick={() => onNavigate(value)}>
          <span className="bottom-nav__icon">
            <Icon name={icon} size={22} />
            {badges[value] ? <b>{badges[value]}</b> : null}
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}
