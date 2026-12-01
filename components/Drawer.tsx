'use client';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { I } from './Icons';
import { t } from './ui';

/**
 * Full-height panel that slides in from the right edge.
 * Swipe it to the right (or tap the backdrop / back button) to close.
 */
export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [dx, setDx] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; t: number; dx: number; lock?: 'x' | 'y' } | null>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      // two frames so the off-screen position is painted before sliding in
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const id = setTimeout(() => setMounted(false), 320);
    return () => clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!mounted) return null;
  const width = panel.current?.offsetWidth || 400;

  return (
    <div className="drawer-wrap" role="dialog" aria-modal="true">
      <div className="drawer-backdrop" style={{ opacity: shown ? 1 - Math.min(dx / width, 1) : 0 }} onClick={onClose} />
      <div
        ref={panel}
        className="drawer"
        style={{
          transform: shown ? `translateX(${dx}px)` : 'translateX(100%)',
          transition: drag.current?.lock === 'x' ? 'none' : undefined,
        }}
        onTouchStart={(e) => {
          const p = e.touches[0];
          drag.current = { x: p.clientX, y: p.clientY, t: Date.now(), dx: 0 };
        }}
        onTouchMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = e.touches[0];
          const mx = p.clientX - d.x;
          const my = p.clientY - d.y;
          if (!d.lock) {
            if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my)) d.lock = 'x';
            else if (Math.abs(my) > 10) d.lock = 'y';
          }
          if (d.lock === 'x') {
            d.dx = Math.max(0, mx);
            setDx(d.dx);
          }
        }}
        onTouchEnd={() => {
          const d = drag.current;
          drag.current = null;
          if (d?.lock === 'x') {
            const speed = d.dx / Math.max(1, Date.now() - d.t);
            if (d.dx > width * 0.3 || speed > 0.5) onClose();
          }
          setDx(0);
        }}
      >
        <div className="drawer-head">
          <button className="iconbtn" onClick={onClose} aria-label={t('Назад')}><I n="back" size={22} /></button>
          {title && <b className="grow">{title}</b>}
        </div>
        <div className="drawer-body">{children}</div>
      </div>
    </div>
  );
}

/** Opens something when the user swipes left starting at the right screen edge */
export function useEdgeSwipe(enabled: boolean, onSwipe: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let s: { x: number; y: number } | null = null;
    const start = (e: TouchEvent) => {
      const p = e.touches[0];
      s = p.clientX > window.innerWidth - 28 ? { x: p.clientX, y: p.clientY } : null;
    };
    const move = (e: TouchEvent) => {
      if (!s) return;
      const p = e.touches[0];
      if (Math.abs(p.clientY - s.y) > 40) s = null;
      else if (s.x - p.clientX > 50) {
        s = null;
        onSwipe();
      }
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
    };
  }, [enabled, onSwipe]);
}
