import { getSession } from '@/lib/auth';
import { q, q1, isDemoDb } from '@/lib/db';
import { isLang } from '@/lib/i18n';
import { getBalance } from '@/lib/wallet';
import { err, handler, ok } from '@/lib/http';
import { cleanAddress, getSettings, newAddressId, withAddressIds } from '@/lib/orders';
import { MAX_ADDRESSES } from '@/lib/domain';
import { VAPID_PUBLIC } from '@/lib/push';
import { smsEnabled } from '@/lib/sms';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const s = await getSession();
  const settings = await getSettings();
  let user: any = null;
  if (s && s.role !== 'admin') {
    const u = await q1<any>(`SELECT id, role, name, phone, data FROM users WHERE id=$1`, [s.uid]);
    if (u) {
      const fixed = withAddressIds(u.data?.addresses || []);
      if (fixed.changed) await q(`UPDATE users SET data = data || jsonb_build_object('addresses', $2::jsonb) WHERE id=$1`, [u.id, JSON.stringify(fixed.list)]);
      const prev = await q1<any>(`SELECT COUNT(*)::int AS n FROM orders WHERE client_id=$1 AND status<>'cancelled'`, [u.id]);
      user = {
        id: u.id,
        role: u.role,
        name: u.name,
        phone: u.phone,
        addresses: fixed.list,
        lastAddressId: u.data?.lastAddressId || null,
        bonus: Number(u.data?.bonus || 0),
        referralCode: u.data?.referralCode,
        referralFirstOrder: !!u.data?.referredBy && (prev?.n || 0) === 0,
        demo: !!u.data?.demo,
        lang: u.data?.lang || null,
        balance: u.role === 'client' ? await getBalance(u.id) : 0,
      };
    }
  } else if (s) user = { id: 'admin', role: 'admin', name: s.name };
  // promo details stay on the server
  const { promos, ...publicSettings } = settings;
  return ok({
    user,
    settings: publicSettings,
    demoDb: isDemoDb,
    demoLogin: process.env.DISABLE_DEMO !== '1',
    vapidPublicKey: VAPID_PUBLIC || null,
    smsEnabled,
  });
});

/** Saves the interface language (used for push notifications) */
export const POST = handler(async (req: Request) => {
  const s = await getSession();
  const b = await req.json().catch(() => ({}));
  if (s && s.role !== 'admin' && isLang(b.lang)) {
    await q(`UPDATE users SET data = data || jsonb_build_object('lang', $2::text) WHERE id=$1`, [s.uid, b.lang]);
  }
  if (s && s.role === 'client' && (b.address || b.removeAddress)) {
    const u = await q1<any>(`SELECT data FROM users WHERE id=$1`, [s.uid]);
    const list: any[] = withAddressIds(u?.data?.addresses || []).list;
    const save = (next: any[], extra: any = {}) =>
      q(`UPDATE users SET data = data || $2::jsonb WHERE id=$1`, [s.uid, JSON.stringify({ addresses: next, ...extra })]);

    if (b.removeAddress) {
      if (list.length <= 1) return err('Нельзя удалить единственный адрес');
      const next = list.filter((a) => a.id !== b.removeAddress);
      await save(next, u?.data?.lastAddressId === b.removeAddress ? { lastAddressId: next[0]?.id || null } : {});
      return ok({ addresses: next });
    }

    // add a new address or update a saved one (matched by id)
    const a = cleanAddress(b.address, await getSettings());
    if (!a.street || !a.house) return err('Укажите улицу и дом');
    if (!a.floor) return err('Укажите этаж');
    if (!a.apt) return err('Укажите квартиру');
    const idx = a.id ? list.findIndex((x) => x.id === a.id) : -1;
    let next: any[];
    if (idx >= 0) next = list.map((x, i) => (i === idx ? a : x));
    else {
      if (list.length >= MAX_ADDRESSES) return err('Можно сохранить не больше 6 адресов');
      a.id = newAddressId();
      next = [...list, a];
    }
    // a freshly added address becomes the one used for the next order
    await save(next, idx >= 0 ? {} : { lastAddressId: a.id });
    return ok({ address: a, addresses: next });
  }
  return ok();
});
