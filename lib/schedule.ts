import { differenceInDays } from '@/lib/date';
import type { PlannerOccurrence, TaskDefinitionSummary } from '@/lib/planner-types';

export function isTaskCompleted(task: TaskDefinitionSummary) {
  // An earlier occurrence doesn't complete an ongoing series.
  if (task.type === 'RECURRING') return Boolean(task.currentWeekCompleted);
  return task.pendingCount === 0 && task.completedCount > 0;
}

export function isUnscheduled(task: TaskDefinitionSummary) {
  return task.type === 'ONE_TIME' && task.pendingCount > 0 && !task.plannedDate && !task.ownDueDate;
}

export function inToday(item: PlannerOccurrence, today: string) {
  if (item.type === 'RECURRING') return item.scheduledDate === today || item.dueDate === today;
  if (item.dueDate && item.dueDate < today) return false;
  return item.dueDate === today || Boolean(item.plannedDate && item.plannedDate <= today);
}

export function nextDate(item: PlannerOccurrence, today: string) {
  if (item.plannedDate && item.plannedDate > today) return item.plannedDate;
  return item.dueDate;
}

export function relativeDay(date: string, today: string) {
  const days = differenceInDays(date, today);
  if (days < 0) return `已逾期 ${-days} 天`;
  if (days === 0) return '今天';
  if (days === 1) return '明天';
  if (days === 2) return '后天';
  return `${days} 天后`;
}

export function deadlineLabel(date: string, today: string) {
  return date < today ? relativeDay(date, today) : relativeDay(date, today) + '截止';
}
