import { protectApi } from '@/lib/auth';
import { createInboxTask } from '@/lib/planner';

export async function POST(request: Request) {
  const denied = await protectApi(request, { mutation: true });
  if (denied) return denied;

  try {
    const { title } = (await request.json()) as { title: string };
    return Response.json(await createInboxTask(title), { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : '无法保存任务';
    return Response.json({ error: message }, { status: 400 });
  }
}
