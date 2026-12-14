'use client';
import { useEffect, useRef } from 'react';

const YEREVAN = { lat: 40.1811, lng: 44.5136 };

/**
 * Taxi-style map: the pin stays in the centre, the user moves the map under it.
 * onMove fires with the new centre when the map stops moving.
 */
export default function PinMap({
  center,
  onMove,
  height = 280,
}: {
  center?: { lat: number; lng: number } | null;
  onMove: (p: { lat: number; lng: number }) => void;
  height?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  // ignore moveend caused by our own setView (when center changes from outside)
  const silent = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mod = await import('leaflet');
      if (cancelled || !el.current || map.current) return;
      const L: any = (mod as any).default || mod;
      const c = center || YEREVAN;
      map.current = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([c.lat, c.lng], center ? 17 : 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current);
      map.current.on('moveend', () => {
        if (silent.current) {
          silent.current = false;
          return;
        }
        const p = map.current.getCenter();
        onMoveRef.current({ lat: p.lat, lng: p.lng });
      });
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // follow outside changes (address picked from the list, geolocation)
  useEffect(() => {
    if (!map.current || !center) return;
    const cur = map.current.getCenter();
    if (Math.abs(cur.lat - center.lat) < 1e-5 && Math.abs(cur.lng - center.lng) < 1e-5) return;
    silent.current = true;
    map.current.setView([center.lat, center.lng], Math.max(map.current.getZoom(), 17));
  }, [center?.lat, center?.lng]);

  return (
    <div className="pinmap" style={{ height }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
      <svg className="pinmap-pin" width="36" height="48" viewBox="0 0 36 48" aria-hidden>
        <path d="M18 47s16-15.6 16-28A16 16 0 0 0 2 19c0 12.4 16 28 16 28Z" fill="var(--g600)" stroke="#fff" strokeWidth="2.5" />
        <circle cx="18" cy="18" r="6" fill="#fff" />
      </svg>
    </div>
  );
}
