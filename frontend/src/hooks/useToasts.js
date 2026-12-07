import { useCallback, useRef, useState } from "react";

let nextId = 1;

/**
 * Short messages at the bottom. A toast with an action ("בטל") stays longer,
 * so there is time to reach it with a thumb.
 */
export default function useToasts() {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (message, tone = "info", action = null) => {
      const id = nextId++;
      // One action toast at a time: a newer undo replaces the older one.
      setToasts((current) => [...(action ? current.filter((toast) => !toast.action) : current), { id, message, tone, action }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), action ? 7000 : tone === "error" ? 6000 : 3000),
      );
    },
    [dismiss],
  );

  return { toasts, push, dismiss };
}
