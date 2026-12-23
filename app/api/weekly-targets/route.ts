import { protectApi } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function POST(request: Request) {
  const denied = await protectApi(request, { mutation: true });
  if (denied) return denied;
  const input = await request.json().catch(() => null) as { id?: string; title: string; quantity: number } | null;
  if (!input) return Response.json({ error: '无效目标' }, { status: 400 });
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  const quantity = input?.quantity;
  if (!title || title.length > 40 || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    return Response.json({ error: '请填写目标名称及 1 到 999 之间的整数' }, { status: 400 });
  }
  const id = input.id || crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getDb();
  const result = input.id
    ? await db.prepare('UPDATE OR IGNORE weekly_targets SET title = ?, quantity = ?, updated_at = ? WHERE id = ?')
      .bind(title, quantity, now, id).run()
    : await db.prepare('INSERT OR IGNORE INTO weekly_targets (id, title, quantity, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, title, quantity, now, now).run();
  if (!result.meta.changes) return Response.json({ error: '目标重名或已移除' }, { status: 409 });
  return Response.json({ id });
}

export async function DELETE(request: Request) {
  const denied = await protectApi(request, { mutation: true });
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return Response.json({ error: '缺少每周目标' }, { status: 400 });
  await getDb().prepare('DELETE FROM weekly_targets WHERE id = ?').bind(id).run();
  return Response.json({ id });
}
