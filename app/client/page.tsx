'use client';
import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Brand } from '@/components/Logo';
import { OrderHead, OrderSummary, Timeline, orderProgress } from '@/components/OrderDetails';
import { AddressFields, emptyAddress } from '@/components/AddressFields';
import { PayModal } from '@/components/Pay';
import { PushToggle } from '@/components/Push';
import { Drawer, useEdgeSwipe } from '@/components/Drawer';
import {
  Disclosure, addrLine, Icon, MenuRow, Modal, PhotoButton, PhotoList, Progress, SectionTitle, Spinner, api, fmtDate, logout, t, toast, useMe, usePoll,
} from '@/components/ui';
import { I, IconBox, PAY_ICON, PayMark, SERVICE_ICON } from '@/components/Icons';
import { Onboarding } from '@/components/Onboarding';
import { LangSwitch, useLang } from '@/components/i18n';
import { DAY_OFF, MAX_ADDRESSES, MIN_SUB_DAYS, PAID_IN_APP, PAYMENTS, WORK_DAYS, localDay, PAYMENT_LABEL, SERVICES, isOnline, Settings, WEEKDAYS, money } from '@/lib/domain';

const MapView = dynamic(() => import('@/components/MapView'), { ssr: false });
const ACTIVE = (s: string) => !['done', 'cancelled'].includes(s);
// old tab names (links, bookmarks) → the merged screens
const TAB_ALIAS: Record<string, string> = { orders: 'new', home: 'new', new: 'new', subs: 'new' };
const ON_STYLE = { background: 'var(--g50)', color: 'var(--g700)' };
/** subscription plans offered from the main screen (days: 0 = Monday) */
const PLANS = [
  { key: 'daily', title: 'Каждый день, кроме воскресенья', days: [0, 1, 2, 3, 4, 5] },
  { key: 'x3', title: '3 раза в неделю', days: [0, 2, 4] },
];
const PAY_SHORT: Record<string, string> = { wallet: 'Баланс', idram: 'Idram', telcell: 'Telcell', online: 'Картой', cash: 'Наличные', card: 'Перевод' };

export default function ClientPage() {
  useLang();
  const { me, reload: reloadMe } = useMe();
  const [tab, setTabRaw] = useState('new');
  const [orderKey, setOrderKey] = useState(0);
  const [subsOpen, setSubsOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const [orders, setOrders] = useState<any[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [walletVersion, setWalletVersion] = useState(0);
  const [pay, setPay] = useState<{ order?: any; purpose: 'order' | 'tip' | 'topup'; amount: number } | null>(null);
  const [tour, setTour] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const openProfile = useCallback(() => setProfileOpen(true), []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);
  useEdgeSwipe(!profileOpen && !pay && !openId, openProfile);
  const setTab = (k: string) => {
    setTabRaw(k);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    if (me && (!me.user || me.user.role !== 'client')) location.replace('/');
  }, [me]);
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('tab');
    if (q && TAB_ALIAS[q]) setTabRaw(TAB_ALIAS[q]);
    if (q === 'profile' || q === 'wallet') setProfileOpen(true);
    if (q === 'subs') setSubsOpen(true);
  }, []);

  const load = () => api('/api/orders').then((d) => setOrders(d.orders)).catch(() => {});
  usePoll(load, 8000);

  if (!me?.user) return <Spinner />;
  if (me.user.role === 'client' && !me.user.addresses?.length) {
    return (
      <div className="shell notabs">
        <div className="topbar"><Brand /></div>
        <div className="stack">
          <div>
            <h1 style={{ margin: 0 }}>{t('Куда приезжать?')}</h1>
            <div className="muted">{t('Укажите адрес один раз — дальше он подставится во все заказы и подписки. Изменить можно в профиле.')}</div>
          </div>
          <div className="card stack"><AddressForm me={me} onSaved={() => reloadMe()} /></div>
        </div>
      </div>
    );
  }
  const active = (orders || []).filter((o) => ACTIVE(o.status));
  const open = orders?.find((o) => o.id === openId);
  const cur = me.settings.currency;

  return (
    <ReloadMe.Provider value={reloadMe}>
    <div className="shell notabs">
      <Onboarding kind="client" force={tour} onClose={() => setTour(false)} />
      <div className="topbar">
        <Brand />
        <div className="row" style={{ gap: 8 }}>
          <button
            className="iconbtn"
            onClick={() => { setTab('new'); setSubsOpen(true); }}
            aria-label={t('Подписка')}
            title={t('Подписка')}
            aria-expanded={subsOpen}
            style={subsOpen ? ON_STYLE : undefined}
          >
            <I n="timer" size={22} />
          </button>
          <button className="chip" onClick={openProfile} style={{ fontWeight: 700, whiteSpace: 'nowrap' }} aria-label={t('Баланс')}>
            <I n="wallet" size={16} style={{ color: 'var(--g600)' }} />{money(me.user.balance, cur)}
          </button>
          <button
            className="iconbtn"
            onClick={openProfile}
            aria-label={t('Профиль')}
            title={t('Профиль')}
            aria-expanded={profileOpen}
            style={profileOpen ? ON_STYLE : undefined}
          >
            <I n="user" size={22} />
          </button>
        </div>
      </div>
      {me.user.demo && <div className="banner row"><I n="info" size={18} />{t('Вы в демо-аккаунте клиента. Попробуйте оформить заказ и откройте демо исполнителя в другой вкладке.')}</div>}

      {tab !== 'new' && (
        <button className="btn plain" style={{ marginBottom: 8, paddingLeft: 0 }} onClick={() => setTab('new')}>
          <I n="back" size={18} />{t('Назад')}
        </button>
      )}

      {tab === 'new' && <ScheduleCta me={me} open={subsOpen} setOpen={setSubsOpen} />}

      {tab === 'new' && (
        <div className={`dd ${orderOpen ? 'open' : ''}`}>
          <button className="cta" onClick={() => setOrderOpen(!orderOpen)} aria-expanded={orderOpen}>
            <span className="ibox"><I n="plus" size={28} stroke={2.4} /></span>
            <span className="grow"><b>{t('Новый заказ')}</b><span className="s">{t('Заказ за минуту · от {sum}', { sum: money(me.settings.basePrice, cur) })}</span></span>
            <I n="down" size={22} style={{ transition: 'transform .2s', transform: orderOpen ? 'rotate(180deg)' : undefined }} />
          </button>
          <div className="dd-list" aria-hidden={!orderOpen}>
            <div className="in">
              <div className="dd-pad">
                {orderOpen && (
                  <NewOrder
                    key={orderKey}
                    me={me}
                    onCreated={(o) => {
                      load();
                      reloadMe();
                      setOrderKey((k) => k + 1);
                      setOrderOpen(false);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                      if (isOnline(o.payment) && o.price > 0) setPay({ order: o, purpose: 'order', amount: o.price });
                      else toast(t('Заказ создан! Ищем исполнителя'));
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'new' && active.length > 0 && (
        <div className="stack" style={{ marginBottom: 24 }}>
          <div className="label">{t('Активные заказы')}</div>
          {active.map((o) => <OrderCard key={o.id} o={o} onOpen={setOpenId} onPay={(o) => setPay({ order: o, purpose: 'order', amount: o.price })} />)}
        </div>
      )}

      <Drawer open={profileOpen} onClose={closeProfile} title={t('Профиль')}>
        <div className="stack">
          <div className="row" style={{ gap: 12 }}>
            <IconBox n="user" size={52} />
            <div className="grow">
              <h2 style={{ margin: 0 }}>{me.user.name}</h2>
              <div className="muted small">{me.user.phone} · {t('Заказов')}: {orders?.length ?? '…'}</div>
            </div>
          </div>
          <Wallet key={walletVersion} me={me} onTopup={(amount) => setPay({ purpose: 'topup', amount })} />
          <History orders={orders} onOpen={setOpenId} />

          <div className="label">{t('Настройки')}</div>
          <div className="menu">
            <MenuRow icon="globe" title={t('Язык')} right={<LangSwitch compact />} />
            <PushToggle vapidKey={me.vapidPublicKey} />
            <Disclosure
              icon="pin"
              title={(me.user.addresses?.length || 0) > 1 ? t('Адреса') : t('Адрес')}
              hint={(me.user.addresses?.length || 0) > 1 ? t('{n} адреса', { n: me.user.addresses.length }) : addrLine(me.user.addresses?.[0], false)}
            >
              <AddressBook me={me} onSaved={reloadMe} />
            </Disclosure>
          </div>

          <div className="label">{t('Ещё')}</div>
          <div className="menu">
            <Referral me={me} />
            <Disclosure icon="tag" title={t('Тарифы')}>
              <dl className="kv">
                <dt>{t('1 мешок')}</dt><dd>{money(me.settings.basePrice, cur)}</dd>
                <dt>{t('Каждый следующий')}</dt><dd>+{money(me.settings.extraBagPrice, cur)}</dd>
                <dt>{t('Подписка')}</dt><dd>{t('−{p}% на каждый вынос', { p: me.settings.subscriptionDiscountPercent })}</dd>
              </dl>
            </Disclosure>
            <MenuRow icon="help" tone="gray" title={t('Как пользоваться')} onClick={() => { setProfileOpen(false); setTour(true); }} />
            <MenuRow icon="download" tone="gray" title={t('Установить приложение на телефон')} href="/install" />
            <MenuRow icon="logout" danger title={t('Выйти')} onClick={logout} right={<span />} />
          </div>
        </div>
      </Drawer>

      {open && (
        <ClientOrderModal
          o={open}
          onClose={() => setOpenId(null)}
          onChange={load}
          onPay={(purpose, amount) => setPay({ order: open, purpose, amount })}
          balance={me.user.balance}
          tipOptions={String(me.settings.tipOptions || '').split(',').map(Number).filter(Boolean)}
        />
      )}
      {pay && (
        <PayModal
          order={pay.order}
          purpose={pay.purpose}
          amount={pay.amount}
          currency={cur}
          balance={pay.purpose === 'topup' ? undefined : me.user.balance}
          onClose={() => setPay(null)}
          onPaid={() => {
            load();
            reloadMe();
            setWalletVersion((v) => v + 1);
            toast(pay.purpose === 'tip' ? t('Спасибо за чаевые!') : pay.purpose === 'topup' ? t('Баланс пополнен') : t('Оплата прошла'));
          }}
        />
      )}
    </div>
    </ReloadMe.Provider>
  );
}

/** Reloads /api/me after an address is added from a form */
const ReloadMe = createContext<() => void>(() => {});

/** The address the next order goes to: the last one used, else the first saved */
function defaultAddress(me: any) {
  const list: any[] = me.user.addresses || [];
  return list.find((a) => a.id === me.user.lastAddressId) || list[0];
}

function AddrText({ a }: { a: any }) {
  return (
    <span className="grow" style={{ minWidth: 0 }}>
      <b className="ellipsis">{a.street}, {a.house}</b>
      <span className="small muted ellipsis" style={{ display: 'block' }}>{[a.entrance && t('подъезд {n}', { n: a.entrance }), a.floor && t('этаж {n}', { n: a.floor }), a.apt && t('кв. {n}', { n: a.apt })].filter(Boolean).join(', ')}</span>
    </span>
  );
}

/**
 * Address choice in the order and subscription forms: a dropdown of saved addresses
 * with "+ Добавить адрес" at the bottom, which opens a compact new-address form.
 */
function AddressPicker({ me, value, onChange }: { me: any; value: any; onChange: (a: any) => void }) {
  const onSaved = useContext(ReloadMe);
  const list: any[] = me.user.addresses || [];
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  return (
    <div className={`addr-dd ${open ? 'open' : ''}`}>
      <button type="button" className="addr-dd-head" onClick={() => { setOpen(!open); setAdding(false); }} aria-expanded={open}>
        <IconBox n="pin" />
        <AddrText a={value} />
        <I n="down" size={20} style={{ color: 'var(--muted)', transition: 'transform .2s', transform: open ? 'rotate(180deg)' : undefined }} />
      </button>
      {open && (
        <div className="addr-dd-body">
          {list.map((a) => (
            <button key={a.id} type="button" className={`addr-opt ${a.id === value.id ? 'on' : ''}`} onClick={() => { onChange(a); setOpen(false); }}>
              <span className="radio" aria-hidden />
              <AddrText a={a} />
            </button>
          ))}
          {adding ? (
            <div className="addr-new">
              <AddressForm
                me={me}
                onCancel={() => setAdding(false)}
                onSaved={(a) => {
                  onSaved();
                  if (a) onChange(a);
                  setAdding(false);
                  setOpen(false);
                }}
              />
            </div>
          ) : (
            list.length < MAX_ADDRESSES && (
              <button type="button" className="addr-opt add" onClick={() => setAdding(true)}>
                <span className="addr-plus"><I n="plus" size={18} stroke={2.4} /></span>
                <b className="grow">{t('Добавить адрес')}</b>
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

/** Profile: saved addresses, each opens for editing; "+" at the bottom adds one more */
function AddressBook({ me, onSaved }: { me: any; onSaved: () => void }) {
  const list: any[] = me.user.addresses || [];
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div className="addr-book">
      {list.map((a) => (
        <div key={a.id} className={`addr-item ${openId === a.id ? 'open' : ''}`}>
          <button type="button" className="addr-opt" onClick={() => setOpenId(openId === a.id ? null : a.id)} aria-expanded={openId === a.id}>
            <I n="pin" size={18} style={{ color: 'var(--g600)', flex: 'none' }} />
            <AddrText a={a} />
            <I n="down" size={18} style={{ color: 'var(--muted)', transition: 'transform .2s', transform: openId === a.id ? 'rotate(180deg)' : undefined }} />
          </button>
          {openId === a.id && (
            <div className="addr-new">
              <AddressForm
                key={a.id}
                me={me}
                initial={a}
                canDelete={list.length > 1}
                onSaved={() => { onSaved(); setOpenId(null); }}
              />
            </div>
          )}
        </div>
      ))}
      {openId === 'new' ? (
        <div className="addr-item open">
          <div className="addr-opt add" style={{ cursor: 'default' }}>
            <span className="addr-plus"><I n="plus" size={18} stroke={2.4} /></span>
            <b className="grow">{t('Новый адрес')}</b>
          </div>
          <div className="addr-new">
            <AddressForm me={me} onCancel={() => setOpenId(null)} onSaved={() => { onSaved(); setOpenId(null); }} />
          </div>
        </div>
      ) : (
        list.length < MAX_ADDRESSES && (
          <button type="button" className="addr-opt add" onClick={() => setOpenId('new')}>
            <span className="addr-plus"><I n="plus" size={18} stroke={2.4} /></span>
            <b className="grow">{t('Добавить адрес')}</b>
          </button>
        )
      )}
    </div>
  );
}

/** Add a new address (no initial) or edit / delete a saved one */
function AddressForm({ me, initial, onSaved, onCancel, canDelete }: { me: any; initial?: any; onSaved: (a?: any) => void; onCancel?: () => void; canDelete?: boolean }) {
  const [addr, setAddr] = useState<any>(emptyAddress(me.settings, initial || {}));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    setBusy(true);
    setError('');
    try {
      const r = await api('/api/me', { body: { address: addr } });
      toast(t('Адрес сохранён'));
      onSaved(r.address);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!confirm(t('Удалить этот адрес?'))) return;
    setBusy(true);
    try {
      await api('/api/me', { body: { removeAddress: initial.id } });
      toast(t('Адрес удалён'));
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const ready = addr.street && addr.house;
  return (
    <div className="stack">
      <AddressFields addr={addr} setAddr={setAddr} settings={me.settings} />
      {error && <div className="error">{error}</div>}
      {ready && <button className="btn block" onClick={save} disabled={busy}>{busy ? <span className="spin" /> : t('Сохранить адрес')}</button>}
      {(onCancel || (initial && canDelete)) && (
        <div className="row between">
          {onCancel ? <button type="button" className="btn plain sm" onClick={onCancel}>{t('Отмена')}</button> : <span />}
          {initial && canDelete && <button type="button" className="btn plain sm" style={{ color: 'var(--danger)' }} onClick={remove} disabled={busy}><I n="trash" size={16} />{t('Удалить')}</button>}
        </div>
      )}
    </div>
  );
}

function OrderCard({ o, onOpen, onPay }: { o: any; onOpen: (id: string) => void; onPay: (o: any) => void }) {
  return (
    <div className="card tap stack" onClick={() => onOpen(o.id)}>
      <OrderHead o={o} />
      {ACTIVE(o.status) && <Progress value={orderProgress(o)} />}
      <div className="row between">
        <div className="meta">
          <span><I n="bag" size={14} />{o.bags} {t(SERVICES[o.service || 'trash'].unit)}</span>
          <span><I n="user" size={14} />{o.workerName || t('ищем исполнителя')}</span>
        </div>
        <b>{money(o.price, o.currency)}</b>
      </div>
      {isOnline(o.payment) && o.paymentStatus === 'pending' && o.status !== 'cancelled' && (
        <button className="btn sm" onClick={(e) => { e.stopPropagation(); onPay(o); }}>
          <I n="card" size={18} />{t('Оплатить {sum}', { sum: money(o.price, o.currency) })}
        </button>
      )}
    </div>
  );
}

/** Big green "Schedule" button on the main screen; opens a dropdown of plans that start a subscription */
/** Big green "Schedule" button on the main screen; the whole subscription flow lives in its dropdown */
function ScheduleCta({ me, open, setOpen }: { me: any; open: boolean; setOpen: (v: boolean) => void }) {
  const s: Settings = me.settings;
  return (
    <div className={`dd ${open ? 'open' : ''}`}>
      <button className="cta" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="ibox"><I n="timer" size={26} /></span>
        <span className="grow"><b>{t('Подписка|tab')}</b><span className="s">{t('Вынос по расписанию · −{p}%', { p: s.subscriptionDiscountPercent })}</span></span>
        <I n="down" size={22} style={{ transition: 'transform .2s', transform: open ? 'rotate(180deg)' : undefined }} />
      </button>
      <div className="dd-list" aria-hidden={!open}>
        <div className="in">
          <div className="dd-pad stack">{open && <Subscriptions me={me} />}</div>
        </div>
      </div>
    </div>
  );
}


function History({ orders, onOpen }: { orders: any[] | null; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const past = (orders || []).filter((o) => !ACTIVE(o.status));
  if (!past.length) return null;
  return (
    <>
      <div className="label">{t('История заказов')}</div>
      <div className="menu">
        {(all ? past : past.slice(0, 4)).map((o) => (
          <MenuRow
            key={o.id}
            icon={SERVICE_ICON[o.service || 'trash']}
            tone={o.status === 'cancelled' ? 'gray' : 'green'}
            title={`${o.address?.street || ''}, ${o.address?.house || ''}`}
            hint={`${fmtDate(o.completedAt || o.createdAt)} · ${o.status === 'cancelled' ? t('Отменён') : money(o.price, o.currency)}`}
            onClick={() => onOpen(o.id)}
          />
        ))}
      </div>
      {past.length > 4 && !all && <button className="btn plain block" onClick={() => setAll(true)}>{t('Показать все ({n})', { n: past.length })}</button>}
    </>
  );
}

function useQuote(body: any) {
  const [qt, setQt] = useState<any>(null);
  const key = JSON.stringify(body);
  useEffect(() => {
    const t = setTimeout(() => api('/api/quote', { body }).then(setQt).catch(() => {}), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return qt;
}


function QuoteLines({ qt, cur }: { qt: any; cur: string }) {
  if (!qt) return null;
  return (
    <div className="stack" style={{ gap: 4 }}>
      {qt.lines.map((l: any, i: number) => (
        <div key={i} className="row between small"><span className="muted">{t(l.label)}</span><span>{money(l.amount, cur)}</span></div>
      ))}
      {qt.discounts.map((l: any, i: number) => (
        <div key={i} className="row between small" style={{ color: 'var(--g600)' }}><span>{t(l.label)}</span><span>−{money(l.amount, cur)}</span></div>
      ))}
    </div>
  );
}

function Stepper({ value, set, max }: { value: number; set: (n: number) => void; max: number }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => set(Math.max(1, value - 1))} aria-label="−">−</button>
      <b>{value}</b>
      <button type="button" onClick={() => set(Math.min(max, value + 1))} aria-label="+">+</button>
    </div>
  );
}

function NewOrder({ me, onCreated }: { me: any; onCreated: (o: any) => void }) {
  const settings: Settings = me.settings;
  const cur = settings.currency;
  // only household trash is offered now (recycling and bulky items were removed)
  const service: string = 'trash';
  const [picked, setPicked] = useState<any>(() => defaultAddress(me));
  const addr = emptyAddress(settings, (me.user.addresses || []).find((a: any) => a.id === picked?.id) || picked || defaultAddress(me));
  const bags = 1;
  const size = 'medium';
  const bulky = false;
  const sundayNow = localDay().weekday === DAY_OFF;
  // the client does not pick a time: every order is taken as soon as possible
  const express = false;
  const balance = me.user.balance || 0;
  const [payment, setPayment] = useState(balance > 0 ? 'wallet' : 'online');
  const [comment, setComment] = useState('');
  const [promo, setPromo] = useState('');
  const [useBonus, setUseBonus] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const qt = useQuote({ service, bags, size, bulky: service === 'trash' && bulky, express, zoneId: addr.zoneId, promo: promo || undefined, useBonus });

  async function submit() {
    setError('');
    setBusy(true);
    try {
      const body = {
        service, address: addr, bags, size, bulky, express, payment, comment, photos, useBonus,
        promo: promo || undefined,
        when: 'asap',
      };
      const r = await api('/api/orders', { body });
      setPhotos([]);
      setComment('');
      setPromo('');
      const fresh = await api('/api/orders');
      onCreated(fresh.orders.find((o: any) => o.id === r.id) || { id: r.id });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const short = !(balance >= (qt?.total ?? 0));

  return (
    <div className="stack">
      {me.user.referralFirstOrder && <div className="note row"><I n="gift" size={18} />{t('Скидка {sum} на первый заказ по приглашению', { sum: money(settings.referralNewClientDiscount, cur) })}</div>}

      <div className="note row"><I n="info" size={18} />{t('Забираем пакеты с мусором объёмом до 60 л')}</div>

      <div className="card stack">
        <SectionTitle icon="camera">{t('Фото у двери')}</SectionTitle>
        <p className="muted small" style={{ margin: 0 }}>{t('Чтобы были видны пакеты и номер квартиры. Исполнитель сверит фото на месте.')}</p>
        <div className="photos">
          <PhotoList urls={photos} onRemove={(i) => setPhotos(photos.filter((_, j) => j !== i))} />
          {photos.length < 4 && (
            <PhotoButton className="addphoto" onUploaded={(u) => setPhotos([...photos, u])}>
              {Icon.camera}
              <span>{t('Фото')}</span>
            </PhotoButton>
          )}
        </div>
      </div>

      <AddressPicker me={me} value={addr} onChange={setPicked} />

      {sundayNow && <div className="note row"><I n="info" size={18} />{t('По воскресеньям мы не выносим мусор. Выберите другой день')}</div>}

      <div className="card stack">
        <SectionTitle icon="wallet">{t('Оплата')}</SectionTitle>
        <div className="tiles" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          {PAYMENTS.map((p) => (
            <button key={p} type="button" className={`tile ${payment === p ? 'on' : ''}`} onClick={() => setPayment(p)} aria-pressed={payment === p} title={t(PAYMENT_LABEL[p])}>
              <PayMark p={p} />
              <span>{t(PAY_SHORT[p])}</span>
            </button>
          ))}
        </div>
        <div className="small" style={{ color: payment === 'wallet' && qt && short ? 'var(--danger)' : 'var(--muted)' }}>
          {payment === 'wallet'
            ? `${t('На балансе {sum}', { sum: money(balance, cur) })}${qt && short ? ` · ${t('не хватает {sum}', { sum: money(qt.total - balance, cur) })}` : ''}`
            : t(PAYMENT_LABEL[payment])}
        </div>
        <div className="menu" style={{ boxShadow: 'none' }}>
          <Disclosure icon="tag" title={t('Промокод и комментарий')} defaultOpen={!!(promo || comment)}>
            <div className="stack">
              <input className="input" placeholder={t('Промокод')} value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} />
              {promo && qt?.promoValid === false && <div className="small" style={{ color: 'var(--danger)' }}>{t('Промокод не найден')}</div>}
              {promo && qt?.promoValid && <div className="small" style={{ color: 'var(--g600)' }}>{t('Промокод применён')} ✓</div>}
              {me.user.bonus > 0 && (
                <label className="check">
                  <I n="gift" size={20} style={{ color: 'var(--g600)' }} />
                  <span className="grow">{t('Списать бонусы ({sum})', { sum: money(me.user.bonus, cur) })}</span>
                  <input type="checkbox" checked={useBonus} onChange={(e) => setUseBonus(e.target.checked)} />
                </label>
              )}
              <textarea className="input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('Комментарий: например, пакеты справа от двери')} />
            </div>
          </Disclosure>
        </div>
        <QuoteLines qt={qt} cur={cur} />
        {error && <div className="error">{error}</div>}
      </div>

      <div className="paybar">
        <div>
          <div className="small muted">{t('Итого')}</div>
          <div className="tot">{qt ? money(qt.total, cur) : '…'}</div>
        </div>
        <button className="btn lg" onClick={submit} disabled={busy || sundayNow}>
          {busy ? <span className="spin" /> : <><I n="check" size={20} stroke={2.6} />{PAID_IN_APP(payment) ? t('Заказать и оплатить') : t('Заказать вынос')}</>}
        </button>
      </div>
    </div>
  );
}

function ClientOrderModal({
  o, onClose, onChange, onPay, tipOptions, balance,
}: { o: any; onClose: () => void; onChange: () => void; onPay: (p: 'order' | 'tip', amount: number) => void; tipOptions: number[]; balance: number }) {
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(body: any, msg: string) {
    setBusy(true);
    try {
      await api(`/api/orders/${o.id}`, { body });
      toast(msg);
      onChange();
    } catch (e: any) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  }
  const showMap = o.address?.lat && ACTIVE(o.status);
  const markers: any[] = [];
  if (o.address?.lat) markers.push({ lat: o.address.lat, lng: o.address.lng, kind: 'home', label: t('Вы') });
  if (o.workerLoc && ['accepted', 'on_way', 'arrived'].includes(o.status)) markers.push({ ...o.workerLoc, kind: 'worker', label: o.workerName?.split(' ')[0] });
  return (
    <Modal title={t('Заказ №{n}', { n: o.num })} onClose={onClose}>
      <div className="stack">
        {isOnline(o.payment) && o.paymentStatus === 'pending' && o.status !== 'cancelled' && (
          <button className="btn block lg" onClick={() => onPay('order', o.price)}><I n="card" size={20} />{t('Оплатить {sum}', { sum: money(o.price, o.currency) })}</button>
        )}
        {showMap && (
          <div className="card stack">
            <SectionTitle icon="map">{o.workerLoc && ['accepted', 'on_way', 'arrived'].includes(o.status) ? t('Где исполнитель') : t('Адрес на карте')}</SectionTitle>
            <MapView markers={markers} height={200} />
            {o.workerLoc && <div className="small muted">{t('Обновлено {time}', { time: fmtDate(o.workerLoc.at) })}</div>}
          </div>
        )}
        <div className="card stack">
          <OrderHead o={o} />
          <OrderSummary o={o} />
        </div>
        <div className="card">
          <SectionTitle icon="route">{t('Ход выполнения')}</SectionTitle>
          <Timeline o={o} />
        </div>
        {o.status === 'done' && !o.rating && (
          <div className="card stack">
            <SectionTitle icon="star">{t('Оцените работу')}</SectionTitle>
            <div className="row">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className="btn plain" style={{ fontSize: 32, padding: 2, color: n <= rating ? '#f59e0b' : '#cbd5e1' }} onClick={() => setRating(n)}>★</button>
              ))}
            </div>
            <textarea className="input" placeholder={t('Отзыв (необязательно)')} value={review} onChange={(e) => setReview(e.target.value)} />
            <button className="btn block" disabled={busy} onClick={() => act({ action: 'rate', rating, review }, t('Спасибо за оценку!'))}>{t('Отправить')}</button>
          </div>
        )}
        {o.rating && <div className="note">{t('Ваша оценка:')} {'★'.repeat(o.rating)} {o.review}</div>}
        {o.status === 'done' && (
          <div className="card stack">
            <SectionTitle icon="gift">{t('Чаевые исполнителю')} {o.tip ? `· ${t('уже {sum}', { sum: money(o.tip, o.currency) })}` : ''}</SectionTitle>
            <div className="chips">
              {tipOptions.map((t) => (
                <button key={t} className="chip" onClick={() => onPay('tip', t)}>+{money(t, o.currency)}</button>
              ))}
            </div>
          </div>
        )}
        {['new', 'accepted'].includes(o.status) && (
          <button className="btn danger block" disabled={busy} onClick={() => confirm(t('Отменить заказ?')) && act({ action: 'cancel' }, t('Заказ отменён'))}>
            <I n="x" size={18} />{t('Отменить заказ')}
          </button>
        )}
      </div>
    </Modal>
  );
}

function Subscriptions({ me }: { me: any }) {
  const settings: Settings = me.settings;
  const [subs, setSubs] = useState<any[] | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const load = () => api('/api/subscriptions').then((d) => setSubs(d.subscriptions)).catch(() => setSubs([]));
  useEffect(() => {
    load();
  }, []);

  async function act(id: string, action: string) {
    try {
      await api('/api/subscriptions', { body: { id, action } });
      load();
    } catch (e: any) {
      toast(e.message);
    }
  }

  if (plan) {
    return <NewSubscription key={plan} me={me} plan={plan} onDone={() => { setPlan(null); load(); toast(t('Подписка оформлена')); }} onCancel={() => setPlan(null)} />;
  }
  const perVisit = Math.round(settings.basePrice * (1 - (settings.subscriptionDiscountPercent || 0) / 100));
  return (
    <>
      {subs === null && <Spinner />}
      {!!subs?.length && (
        <>
          <div className="label">{t('Мои подписки')}</div>
          {subs.map((s) => (
            <div key={s.id} className="card stack">
              <div className="ohead">
                <IconBox n="repeat" tone={s.active ? 'green' : 'gray'} />
                <div className="grow">
                  <b>{t(SERVICES[s.service]?.title)}</b>
                  <div className="small muted">{s.address?.street}, {s.address?.house}, {t('кв. {n}', { n: s.address?.apt })}</div>
                </div>
                <span className={`badge ${s.active ? 'green' : 'gray'}`}>{s.active ? t('Активна') : t('На паузе')}</span>
              </div>
              <div className="chips">
                {WORK_DAYS.map((i) => (
                  <span key={i} className={`chip ${s.days.includes(i) ? 'on' : ''}`} style={{ padding: '4px 10px' }}>{t(WEEKDAYS[i])}</span>
                ))}
              </div>
              <div className="row between">
                <div className="meta">
                  <span><I n="bag" size={14} />{s.bags} {t(SERVICES[s.service]?.unit)}</span>
                  <span><PayMark p={s.payment} size={14} />{t(PAY_SHORT[s.payment] || s.payment)}</span>
                </div>
                <b className="small">{t('{sum} за вынос', { sum: money(s.perVisit, settings.currency) })}</b>
              </div>
              <div className="row">
                <button className="btn ghost sm grow" onClick={() => act(s.id, 'toggle')}><I n={s.active ? 'pause' : 'play'} size={16} />{s.active ? t('Пауза') : t('Возобновить')}</button>
                <button className="iconbtn" style={{ color: 'var(--danger)' }} aria-label={t('Удалить')} title={t('Удалить')} onClick={() => confirm(t('Удалить подписку?')) && act(s.id, 'delete')}><I n="trash" size={18} /></button>
              </div>
            </div>
          ))}
          <div className="label">{t('Новая подписка')}</div>
        </>
      )}
      <div className="menu" style={{ boxShadow: 'none' }}>
        {PLANS.map((p) => (
          <MenuRow
            key={p.key}
            icon="calendar"
            title={t(p.title)}
            hint={`${p.days.map((d) => t(WEEKDAYS[d])).join(', ')} · ≈ ${t('{sum} в месяц', { sum: money(Math.round(perVisit * p.days.length * 4.3), settings.currency) })}`}
            onClick={() => setPlan(p.key)}
          />
        ))}
      </div>
    </>
  );
}

function NewSubscription({ me, plan, onDone, onCancel }: { me: any; plan?: string; onDone: () => void; onCancel: () => void }) {
  const settings: Settings = me.settings;
  const service: string = 'trash';
  const [picked, setPicked] = useState<any>(() => defaultAddress(me));
  const addr = emptyAddress(settings, (me.user.addresses || []).find((a: any) => a.id === picked?.id) || picked || defaultAddress(me));
  const [days, setDays] = useState<number[]>(PLANS.find((x) => x.key === plan)?.days || [0, 2, 4]);
  const workDays = days.filter((d) => WORK_DAYS.includes(d));
  // pickup time is not chosen by the client; the server uses its default
  const time = '09:00';
  const [bags, setBags] = useState(1);
  const [payment, setPayment] = useState('online');
  const [error, setError] = useState('');
  const qt = useQuote({ service, bags, size: 'medium', zoneId: addr.zoneId, subscription: true, useBonus: false });

  async function save() {
    setError('');
    try {
      await api('/api/subscriptions', { body: { service, address: addr, days: workDays, time, bags, payment } });
      onDone();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="stack">
      <SectionTitle icon="repeat">{t(PLANS.find((x) => x.key === plan)?.title || 'Новая подписка')}</SectionTitle>
      <div className="small muted">{t('Выносим мусор по расписанию, вам ничего не нужно заказывать. Скидка {p}% на каждый вынос. Заказ создаётся автоматически утром в выбранные дни.', { p: settings.subscriptionDiscountPercent })}</div>
      <div>
        <div className="small" style={{ marginBottom: 6, color: workDays.length < MIN_SUB_DAYS ? 'var(--danger)' : 'var(--muted)' }}>{t('Дни недели')} · {t('минимум {n} дня, по воскресеньям не выносим', { n: MIN_SUB_DAYS })}</div>
        <div className="chips">
          {WORK_DAYS.map((i) => WEEKDAYS[i]).map((d, i) => (
            <button key={d} type="button" className={`chip ${days.includes(i) ? 'on' : ''}`} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}>{t(d)}</button>
          ))}
        </div>
      </div>
      <div className="row between">
        <span style={{ fontWeight: 600 }}>{t('Количество мешков')}</span>
        <Stepper value={bags} set={setBags} max={settings.maxBags} />
      </div>
      <AddressPicker me={me} value={addr} onChange={setPicked} />
      <div className="tiles" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {PAYMENTS.map((p) => (
          <button key={p} type="button" className={`tile ${payment === p ? 'on' : ''}`} onClick={() => setPayment(p)} aria-pressed={payment === p} title={t(PAYMENT_LABEL[p])}>
            <PayMark p={p} />
            <span>{t(PAY_SHORT[p])}</span>
          </button>
        ))}
      </div>
      {qt && (
        <div className="row between">
          <span className="muted">{t('За вынос (−{p}%)', { p: settings.subscriptionDiscountPercent })}</span>
          <span className="price">{money(qt.total, settings.currency)}</span>
        </div>
      )}
      {qt && <div className="small muted">≈ {t('{sum} в месяц', { sum: money(qt.total * workDays.length * 4.3, settings.currency) })}</div>}
      {error && <div className="error">{error}</div>}
      <div className="row">
        <button className="btn grow" onClick={save} disabled={workDays.length < MIN_SUB_DAYS}>{t('Оформить подписку')}</button>
        <button className="btn plain" onClick={onCancel}>{t('Отмена')}</button>
      </div>
    </div>
  );
}

function Referral({ me }: { me: any }) {
  const code = me.user.referralCode;
  if (!code) return null;
  const link = typeof location !== 'undefined' ? `${location.origin}/?ref=${code}` : '';
  const s = me.settings;
  async function share() {
    const text = t('Выношу мусор через GreenDrop. Скидка {sum} на первый заказ: {link}', { sum: money(s.referralNewClientDiscount, s.currency), link });
    try {
      if (navigator.share) await navigator.share({ title: 'GreenDrop', text, url: link });
      else {
        await navigator.clipboard.writeText(text);
        toast(t('Ссылка скопирована'));
      }
    } catch {}
  }
  return (
    <Disclosure icon="gift" title={t('Пригласите друзей')} hint={t('Бонус {sum} за каждого друга', { sum: money(s.referralBonus, s.currency) })}>
      <div className="stack">
        <div className="small">
          {t('Друг получит {a} скидки на первый заказ, а вы {b} бонусов, когда его заказ будет выполнен.', { a: money(s.referralNewClientDiscount, s.currency), b: money(s.referralBonus, s.currency) })}
        </div>
        <div className="row">
          <code className="input grow" style={{ display: 'flex', alignItems: 'center', fontWeight: 700, letterSpacing: 1 }}>{code}</code>
          <button className="btn" onClick={share}><I n="share" size={18} />{t('Поделиться')}</button>
        </div>
      </div>
    </Disclosure>
  );
}

const TX_ICON: Record<string, string> = { topup: 'plus', order: 'trash', refund: 'back', tip: 'gift', admin: 'settings' };

function Wallet({ me, onTopup }: { me: any; onTopup: (amount: number) => void }) {
  const cur = me.settings.currency;
  const [data, setData] = useState<{ balance: number; tx: any[] } | null>(null);
  const [custom, setCustom] = useState('');
  useEffect(() => {
    api('/api/wallet').then(setData).catch(() => setData({ balance: me.user.balance || 0, tx: [] }));
  }, [me.user.balance]);
  const balance = data?.balance ?? me.user.balance ?? 0;
  return (
    <>
      <div className="wallet-card">
        <div className="row between">
          <div className="l row" style={{ gap: 6 }}><I n="wallet" size={18} />{t('Баланс GreenDrop')}</div>
          {me.user.bonus > 0 && <span className="small" style={{ opacity: 0.9 }}>{t('Бонусы')}: {money(me.user.bonus, cur)}</span>}
        </div>
        <div className="v">{money(balance, cur)}</div>
        <div className="grid3" style={{ position: 'relative', zIndex: 1 }}>
          {[1000, 2000, 5000].map((a) => (
            <button key={a} className="btn sm" onClick={() => onTopup(a)}>+{money(a, cur)}</button>
          ))}
        </div>
      </div>
      <div className="menu">
        <Disclosure icon="plus" title={t('Другая сумма')}>
          <div className="row">
            <input className="input grow" inputMode="numeric" placeholder={t('Сумма')} value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            <button className="btn" disabled={Number(custom) < 100} onClick={() => onTopup(Number(custom))}>{t('Пополнить')}</button>
          </div>
          <div className="small muted" style={{ marginTop: 8 }}>{t('Демо-режим: пополнение без списания реальных денег.')}</div>
        </Disclosure>
        <Disclosure icon="list" title={t('История операций')} hint={data?.tx.length ? `${data.tx.length}` : undefined}>
          {data === null ? (
            <Spinner />
          ) : data.tx.length === 0 ? (
            <div className="muted small">{t('Операций пока нет')}</div>
          ) : (
            data.tx.map((x) => (
              <div key={x.id} className="tx">
                <div className="ic"><I n={TX_ICON[x.kind] || 'info'} size={18} style={{ color: 'var(--g600)' }} /></div>
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{t(x.note || x.kind)}</div>
                  <div className="small muted">{fmtDate(x.at)}</div>
                </div>
                <div className={`amt ${x.amount > 0 ? 'plus' : ''}`}>{x.amount > 0 ? '+' : '−'}{money(Math.abs(x.amount), cur)}</div>
              </div>
            ))
          )}
        </Disclosure>
      </div>
    </>
  );
}
