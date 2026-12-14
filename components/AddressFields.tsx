'use client';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { t, toast } from './ui';
import { getLang } from './i18n';
import { I } from './Icons';
import type { Settings } from '@/lib/domain';

const PinMap = dynamic(() => import('./PinMap'), { ssr: false, loading: () => <div style={{ height: 280 }} /> });

export function emptyAddress(settings: any, last: any = {}) {
  return {
    ...(last.id ? { id: last.id } : {}),
    city: last.city || t(settings.serviceArea) || '',
    street: last.street || '',
    house: last.house || '',
    entrance: last.entrance || '',
    floor: last.floor || '',
    apt: last.apt || '',
    intercom: last.intercom || '',
    zoneId: last.zoneId || '',
    lat: last.lat,
    lng: last.lng,
  };
}

type Geo = { street: string; house: string; city: string; district: string; lat: number; lng: number };

const NOMINATIM = 'https://nominatim.openstreetmap.org';
// rough Yerevan box, used to rank search results (not a hard limit)
const VIEWBOX = '44.36,40.25,44.62,40.08';

function fromNominatim(j: any): Geo {
  const a = j.address || {};
  return {
    street: a.road || a.pedestrian || a.street || a.square || '',
    house: a.house_number || '',
    city: a.city || a.town || a.village || '',
    district: a.city_district || a.suburb || a.borough || '',
    lat: +(+j.lat).toFixed(6),
    lng: +(+j.lon).toFixed(6),
  };
}

async function reverseGeocode(lat: number, lng: number): Promise<Geo | null> {
  try {
    const r = await fetch(`${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lng}&accept-language=${getLang()}&zoom=18`);
    const j = await r.json();
    return { ...fromNominatim(j), lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
  } catch {
    return null;
  }
}

async function searchAddress(text: string, signal: AbortSignal): Promise<Geo[]> {
  const url = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=am&viewbox=${VIEWBOX}&accept-language=${getLang()}&q=${encodeURIComponent(text)}`;
  const r = await fetch(url, { signal });
  const list = await r.json();
  const seen = new Set<string>();
  return (Array.isArray(list) ? list : [])
    .map(fromNominatim)
    .filter((g) => g.street && !seen.has(g.street + g.house) && seen.add(g.street + g.house));
}

/** "ул. Абовяна 12" / "Абовяна, 12а" → street + house */
function splitTyped(text: string) {
  const m = text.trim().match(/^(.*?)[,\s]+(\d+[\p{L}\d/-]*)$/u);
  return m ? { street: m[1].replace(/,\s*$/, '').trim(), house: m[2] } : { street: text.trim(), house: '' };
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, '');

/** Match an OSM district name to one of the service zones */
function guessZone(settings: Settings, district: string) {
  const d = norm(district);
  if (!d) return '';
  return settings.zones?.find((z) => d.includes(norm(z.name)) || d.includes(norm(t(z.name))))?.id || '';
}

/**
 * Compact, taxi-style address entry: first the street and house (search or map pin),
 * then the details (entrance, floor, flat…) open up.
 */
export function AddressFields({ addr, setAddr, settings }: { addr: any; setAddr: (a: any) => void; settings: Settings }) {
  const [query, setQuery] = useState(addr.street ? `${addr.street}${addr.house ? ', ' + addr.house : ''}` : '');
  const [hits, setHits] = useState<Geo[]>([]);
  const [searching, setSearching] = useState(false);
  const [focused, setFocused] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const typed = useRef(false);
  const addrRef = useRef(addr);
  addrRef.current = addr;

  const set = (k: string) => (e: any) => setAddr({ ...addr, [k]: e.target.value });
  const hasPlace = !!(addr.street && addr.house);

  // search as the user types (debounced, Nominatim asks for ≤ 1 req/s)
  useEffect(() => {
    if (!typed.current) return;
    const text = query.trim();
    if (text.length < 3) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        setHits(await searchAddress(text, ctrl.signal));
      } catch {
        /* aborted or offline */
      } finally {
        setSearching(false);
      }
    }, 700);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  function apply(g: Geo, typedHouse?: string) {
    const a = addrRef.current;
    const house = g.house || typedHouse || '';
    const next = {
      ...a,
      street: g.street || a.street,
      house: house || (g.street === a.street ? a.house : ''),
      city: g.city || a.city,
      lat: g.lat,
      lng: g.lng,
      zoneId: guessZone(settings, g.district) || a.zoneId,
    };
    setAddr(next);
    typed.current = false;
    setQuery(next.street ? `${next.street}${next.house ? ', ' + next.house : ''}` : '');
    setHits([]);
  }

  function onType(v: string) {
    typed.current = true;
    setQuery(v);
    // manual entry still works without picking a suggestion
    const s = splitTyped(v);
    setAddr({ ...addrRef.current, street: s.street, house: s.house, lat: undefined, lng: undefined });
  }

  async function onMapMove(p: { lat: number; lng: number }) {
    setGeoBusy(true);
    const g = await reverseGeocode(p.lat, p.lng);
    setGeoBusy(false);
    if (g) apply(g);
    else setAddr({ ...addrRef.current, lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) });
  }

  function locate() {
    if (!navigator.geolocation) return toast(t('Геолокация недоступна'));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setShowMap(true);
        await onMapMove({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        setLocating(false);
        toast(t('Не удалось определить местоположение. Отметьте точку на карте'));
        setShowMap(true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const typedHouse = splitTyped(query).house;
  // a street without a number gets the typed one, so drop rows that end up the same
  const shown = hits.filter((g, i) => hits.findIndex((h) => h.street === g.street && (h.house || typedHouse) === (g.house || typedHouse)) === i);

  return (
    <div className="stack">
      <div className="addr-search">
        <div className="addr-line">
          <I n="pin" size={20} style={{ color: 'var(--g600)', flex: 'none' }} />
          <input
            className="grow"
            value={query}
            onChange={(e) => onType(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 200)}
            placeholder={t('Улица и дом')}
            aria-label={t('Улица и дом')}
            autoComplete="off"
            enterKeyHint="search"
          />
          {searching || geoBusy ? <span className="spin" style={{ flex: 'none' }} /> : query && (
            <button type="button" className="addr-x" onClick={() => onType('')} aria-label={t('Очистить')}><I n="x" size={16} /></button>
          )}
        </div>
        {focused && shown.length > 0 && (
          <div className="addr-hits">
            {shown.map((g, i) => (
              <button key={i} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => apply(g, typedHouse)}>
                <b>{g.street}{(g.house || typedHouse) ? `, ${g.house || typedHouse}` : ''}</b>
                <span className="small muted">{[g.district, g.city].filter(Boolean).join(', ')}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="row" style={{ gap: 8 }}>
        <button type="button" className={`btn ${showMap ? '' : 'ghost'} sm grow`} onClick={() => setShowMap(!showMap)} aria-pressed={showMap}>
          <I n="map" size={18} />{showMap ? t('Скрыть карту') : t('Уточнить на карте')}
        </button>
        <button type="button" className="btn ghost sm" onClick={locate} disabled={locating} aria-label={t('Моё местоположение')} title={t('Моё местоположение')}>
          {locating ? <span className="spin" /> : <I n="locate" size={18} />}
        </button>
      </div>

      {showMap && (
        <div className="stack" style={{ gap: 6 }}>
          <PinMap center={addr.lat ? { lat: addr.lat, lng: addr.lng } : null} onMove={onMapMove} />
          <div className="small muted">{t('Двигайте карту, чтобы метка стояла на вашем подъезде.')}</div>
        </div>
      )}

      {hasPlace && (
        <div className="stack addr-more">
          <div className="grid3">
            <label className="f"><span>{t('Подъезд')}</span><input className="input" inputMode="numeric" value={addr.entrance} onChange={set('entrance')} /></label>
            <label className="f"><span>{t('Этаж')}</span><input className="input" inputMode="numeric" value={addr.floor} onChange={set('floor')} /></label>
            <label className="f"><span>{t('Квартира')}</span><input className="input" value={addr.apt} onChange={set('apt')} /></label>
          </div>
          <div className="grid2">
            <label className="f"><span>{t('Код домофона')}</span><input className="input" value={addr.intercom} onChange={set('intercom')} placeholder={t('необязательно')} /></label>
            <label className="f">
              <span>{t('Район')}</span>
              <select className="input" value={addr.zoneId || ''} onChange={set('zoneId')}>
                <option value="">{t('— выберите —')}</option>
                {settings.zones?.map((z) => (
                  <option key={z.id} value={z.id}>{t(z.name)}{z.extra ? ` (+${z.extra} ${settings.currency})` : ''}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
