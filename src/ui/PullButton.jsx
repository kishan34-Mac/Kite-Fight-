import { useEffect, useRef, useState } from 'react';

export default function PullButton({ active = false, onChange }) {
  const [pressed, setPressed] = useState(false);
  const pointerIdRef = useRef(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    return () => {
      if (pointerIdRef.current !== null) {
        pointerIdRef.current = null;
        onChangeRef.current?.(false);
      }
    };
  }, []);

  const release = (e) => {
    if (pointerIdRef.current === null) return;
    if (e && e.pointerId !== undefined && e.pointerId !== pointerIdRef.current) return;
    pointerIdRef.current = null;
    setPressed(false);
    onChange?.(false);
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId ?? 0;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
    setPressed(true);
    onChange?.(true);
  };

  const isVisualActive = pressed || active;

  return (
    <button
      type="button"
      className={`pull-btn${isVisualActive ? ' pull-btn--active' : ''}`}
      aria-label="Pull string (kheench)"
      aria-pressed={isVisualActive}
      onPointerDown={handlePointerDown}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="pull-btn-hi">खींच</span>
      <span className="pull-btn-en">Pull</span>
    </button>
  );
}
