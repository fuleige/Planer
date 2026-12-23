import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { PlannerApp } from '@/components/planner/planner-app';
import { getAuthStatus } from '@/lib/auth';
import { getPlannerData } from '@/lib/planner';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ view?: string | string[]; focus?: string | string[] }> }) {
  const requestHeaders = await headers();
  const auth = await getAuthStatus(requestHeaders.get('cookie'));
  if (!auth.authenticated) redirect('/login');

  const { view: requestedView, focus } = await searchParams;
  const initialView = requestedView === 'upcoming' || requestedView === 'plan' || requestedView === 'inbox' ? requestedView : 'today';
  const initialData = await getPlannerData(14);
  return <PlannerApp initialData={initialData} initialView={initialView} initialPlanSection={initialView === 'plan' && typeof focus === 'string' ? focus : null} />;
}
