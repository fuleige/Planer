'use client';

import type { ReactNode } from 'react';
import { INBOX_AREA_ID, INBOX_GOAL_ID } from '@/lib/planner-inbox';
import type { PlannerData, TaskDefinitionSummary } from '@/lib/planner-types';

export function planSectionId(kind: 'area' | 'goal' | 'project', id: string) {
  if (id === INBOX_AREA_ID || id === INBOX_GOAL_ID) return 'plan-inbox';
  return `plan-${kind}-${id}`;
}

export function parentPlanSection(goalId: string, projectId: string | null, reason?: string | null) {
  return projectId && !reason?.includes('目标') ? planSectionId('project', projectId) : planSectionId('goal', goalId);
}

export function PlanLink({ sectionId, onNavigate, children, className }: {
  sectionId: string;
  onNavigate: (sectionId: string) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={`/?view=plan&focus=${encodeURIComponent(sectionId)}`}
      className={className ?? 'min-w-0 rounded-sm [overflow-wrap:anywhere] text-[#536b93] dark:text-[#a8bfe9] underline-offset-2 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        onNavigate(sectionId);
      }}
    >
      {children}
    </a>
  );
}

type TaskPathSource = {
  areaId?: string;
  areaName?: string;
  areaColor?: string;
  goalId: string;
  goalTitle?: string;
  projectId: string | null;
  projectTitle?: string | null;
};

export function taskPath(data: PlannerData, task: TaskDefinitionSummary): TaskPathSource {
  const goal = data.goals.find((item) => item.id === task.goalId);
  const area = data.areas.find((item) => item.id === goal?.areaId);
  const project = data.projects.find((item) => item.id === task.projectId);
  return {
    areaId: area?.id, areaName: area?.name, areaColor: area?.color,
    goalId: task.goalId, goalTitle: goal?.title,
    projectId: task.projectId, projectTitle: project?.title,
  };
}

export function TaskPath({ source, onNavigate }: { source: TaskPathSource; onNavigate: (sectionId: string) => void }) {
  const { areaId, areaName, areaColor, goalId, goalTitle, projectId, projectTitle } = source;
  const segments = goalId === INBOX_GOAL_ID
    ? [{ id: planSectionId('goal', goalId), title: '收集箱' }]
    : [
        areaId && areaName ? { id: planSectionId('area', areaId), title: areaName } : null,
        goalTitle ? { id: planSectionId('goal', goalId), title: goalTitle } : null,
        projectId && projectTitle ? { id: planSectionId('project', projectId), title: projectTitle } : null,
      ].filter((segment) => segment !== null);
  if (!segments.length) return null;

  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      {areaColor ? <span className="size-1.5 shrink-0 rounded-full" style={{ background: areaColor }} aria-hidden="true" /> : null}
      {segments.map(({ id, title }, index) => (
        <span key={id} className={`inline-flex min-w-0 items-baseline gap-1.5 ${index === 2 ? 'max-sm:basis-full max-sm:pl-2' : ''}`}>
          {index > 0 ? <span aria-hidden="true">›</span> : null}
          <PlanLink sectionId={id} onNavigate={onNavigate}>{title}</PlanLink>
        </span>
      ))}
    </span>
  );
}
