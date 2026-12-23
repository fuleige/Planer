import { protectApi } from '@/lib/auth';
import { updateTaskPlan, type PlanInput } from '@/lib/planner';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await protectApi(request, { mutation: true });
  if (denied) return denied;
  try {
    const input = await request.json() as PlanInput;
    return Response.json(await updateTaskPlan((await context.params).id, input));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : '无法调整计划' }, { status: 400 });
  }
}
