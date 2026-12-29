import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const HOLD_MS = 900;

/** Destructive action: fires only after a full press-and-hold. Holding Space or Enter works too. */
export function HoldButton({ children, onConfirm, className = '' }: { children: ReactNode; onConfirm: () => void; className?: string }) {
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const fired = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const press = () => {
    if (holding) return;
    fired.current = false;
    setHint(false);
    setHolding(true);
    timer.current = setTimeout(() => {
      fired.current = true;
      setHolding(false);
      onConfirm();
    }, HOLD_MS);
  };
  const release = () => {
    if (!holding) return;
    clearTimeout(timer.current);
    setHolding(false);
    if (!fired.current) setHint(true);
  };
  const isKey = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ';

  return (
    <button
      type="button"
      className={`btn btn--danger hold${holding ? ' is-holding' : ''} ${className}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // Touch keeps the pointer on the button by default; let go so sliding off cancels
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        press();
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onBlur={release}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!isKey(e)) return;
        e.preventDefault();
        if (!e.repeat) press();
      }}
      onKeyUp={(e) => isKey(e) && release()}
    >
      <span className="hold__fill" aria-hidden />
      <span className="hold__label">{hint ? 'Keep holding to confirm' : children}</span>
    </button>
  );
}
