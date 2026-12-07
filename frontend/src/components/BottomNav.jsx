import { useLayoutEffect, useRef } from "react";
import Icon from "./Icon.jsx";

const TABS = [
  ["today", "היום", "today"],
  ["crm", "לידים", "users"],
  ["messages", "הודעות", "inbox"],
  ["automations", "אוטומציות", "zap"],
];

/** Phone navigation: within thumb reach, and it frees the top of the screen. */
export default function BottomNav({ page, onNavigate, badges = {} }) {
  const nav = useRef(null);

  // The bar's real height depends on the phone (system font size, home indicator),
  // so publish it for the page to keep its content clear of it.
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const root = document.documentElement;
    const publish = () => {
      const height = el.offsetHeight;
      if (height > 0) root.style.setProperty("--nav-h", `${height}px`);
      else root.style.removeProperty("--nav-h");
    };
    publish();
    const observer = new ResizeObserver(publish);
    // border-box: the home-indicator padding changes the height without touching the content.
    observer.observe(el, { box: "border-box" });
    return () => { observer.disconnect(); root.style.removeProperty("--nav-h"); };
  }, []);

  return (
    <nav className="bottom-nav" aria-label="ניווט ראשי" ref={nav}>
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
