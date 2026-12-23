import { protectApi } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function PATCH(request: Request) {
  const denied = await protectApi(request, { mutation: true });
  if (denied) return denied;
  const input = await request.json().catch(() => null) as { theme?: string } | null;
  const theme = input?.theme;
  if (!theme || !['auto', 'light', 'dark'].includes(theme)) {
    return Response.json({ error: '请选择有效的外观模式' }, { status: 400 });
  }
  const now = new Date().toISOString();
  await getDb().prepare(`
    INSERT INTO user_preferences (id, theme, created_at, updated_at)
    VALUES ('default', ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET theme = excluded.theme, updated_at = excluded.updated_at
  `).bind(theme, now, now).run();
  return Response.json({ theme });
}
