import { q } from '@/lib/db';
import { err, handler, ok, requireRole } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Admin maintenance: delete every order (and the order photos). Not available to the demo admin. */
export const POST = handler(async (req: Request) => {
  const s = await requireRole('admin');
  if (s.demo || /демо/i.test(s.name || '')) return err('Недоступно в демо-режиме. Войдите с паролем администратора', 403);
  const b = await req.json().catch(() => ({}));
  if (b.action !== 'clearAll' || b.confirm !== 'DELETE') return err('Неверный запрос');
  const n = await q<any>(`SELECT COUNT(*)::int AS n FROM orders`);
  await q(`DELETE FROM orders`);
  await q(`DELETE FROM photos`);
  await q(`SELECT setval(pg_get_serial_sequence('orders','num'), 1, false)`);
  return ok({ deleted: n[0]?.n || 0 });
});
