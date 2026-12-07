import { useEffect } from "react";

/** Bottom sheet on the phone, centred card on a wide screen. */
export default function Sheet({ title, subtitle, onClose, children, footer, bodyClassName = "" }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet__head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="sheet__close" onClick={onClose} aria-label="סגור">✕</button>
        </header>
        <div className={`sheet__body ${bodyClassName}`}>{children}</div>
        {footer ? <footer className="sheet__foot">{footer}</footer> : null}
      </section>
    </div>
  );
}
