export default function ToastStack({ toasts, onDismiss }) {
  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast--${toast.tone}${toast.action ? " toast--action" : ""}`}>
          <button type="button" className="toast__text" onClick={() => onDismiss(toast.id)}>{toast.message}</button>
          {toast.action ? (
            <button type="button" className="toast__action" onClick={() => { onDismiss(toast.id); toast.action.run(); }}>
              {toast.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
