'use client';

import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  ArrowLeft,
  Ban,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ClockAlert,
  CircleDashed,
  FolderKanban,
  Inbox,
  Layers3,
  ListTree,
  LogOut,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Repeat2,
  RotateCcw,
  Search,
  SunMedium,
  Target,
  Trash2,
} from 'lucide-react';
import {
  CreateStructureDialog,
  type StructureKind,
} from '@/components/planner/create-structure-dialog';
import { CreateTaskDialog } from '@/components/planner/create-task-dialog';
import { AppearanceMenu, useAppearance } from './appearance';
import { TaskToolsContext, TaskTitle } from './task-tools';
import { PlannerSearch } from './search';
import { WeeklyTargetDialog } from './weekly-targets';
import { deadlineLabel, inToday, isTaskCompleted, isUnscheduled, nextDate } from '@/lib/schedule';
import { jumpTarget, revealTarget } from './jump-target';
import { TodayHeading, TodayRail, UpcomingView, type AgendaFocus } from '@/components/planner/agenda';
import { QuickTaskDialog, QuickTaskInput } from '@/components/planner/quick-task-dialog';
import { PlanLink, planSectionId, taskPath } from '@/components/planner/plan-links';
import { TrashDialog } from '@/components/planner/trash-dialog';
import { TaskRow } from '@/components/planner/task-row';
import { TaskInstancesDialog } from '@/components/planner/task-instances-dialog';
import { RescheduleOverdueDialog } from '@/components/planner/reschedule-overdue-dialog';
import { WeeklyHandledCard } from '@/components/planner/weekly-handled-card';
import { PlannerWebMcpTools } from '@/components/planner/webmcp-tools';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { addDays, dateInTimeZone, minDate, weekStart } from '@/lib/date';
import { timeStatusLabel, type TimeStatus } from '@/lib/duration';
import { INBOX_AREA_ID, INBOX_GOAL_ID } from '@/lib/planner-inbox';
import type {
  AreaSummary,
  GoalSummary,
  PlannerData,
  PlannerOccurrence,
  ProjectSummary,
  TaskDefinitionSummary,
  TaskStatus,
  ThemeMode,
} from '@/lib/planner-types';

type View = 'today' | 'upcoming' | 'plan' | 'inbox';
type PlanFilter = 'all' | 'undated' | 'unscheduled';
type PlanFocus = { sectionId: string; returnView: Exclude<View, 'plan'> | null };
type ManageKind = 'AREA' | 'GOAL' | 'PROJECT' | 'TASK';
type ManageTarget = { kind: ManageKind; id: string };
type NewStructureRequest = { kind: StructureKind; parentId?: string; sequence: number };
type NewTaskRequest = { goalId?: string; projectId?: string; sequence: number };
type ActionTarget = {
  kind: 'TASK' | 'GOAL' | 'PROJECT' | 'OCCURRENCE';
  id: string;
  title: string;
  action: 'STOP' | 'RESUME' | 'COMPLETE' | 'REOPEN' | 'ABANDON' | 'RESTORE' | 'CLEAR' | 'WEEK_COMPLETE';
};

const manageLabels: Record<ManageKind, string> = { AREA: '领域', GOAL: '目标', PROJECT: '项目', TASK: '任务' };
const manageEndpoints: Record<ManageKind, string> = { AREA: '/api/areas', GOAL: '/api/goals', PROJECT: '/api/projects', TASK: '/api/tasks' };

function shortDate(date: string) {
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(
    new Date(`${date}T00:00:00`),
  );
}

function canManageDefinition(data: PlannerData, occurrence: PlannerOccurrence) {
  return data.goals.some((goal) => goal.id === occurrence.goalId && goal.status === 'ACTIVE')
    && (!occurrence.projectId || data.projects.some((project) => project.id === occurrence.projectId && project.status === 'ACTIVE'));
}

function parentBlockReason(data: PlannerData, goalId: string, projectId: string | null) {
  const goal = data.goals.find((item) => item.id === goalId);
  const project = projectId ? data.projects.find((item) => item.id === projectId) : null;
  if (goal?.status === 'COMPLETED') return '请先手动重新打开所属目标';
  if (goal?.status === 'ABANDONED') return '请先恢复所属目标';
  if (project?.status === 'COMPLETED') return '请先手动重新打开所属项目';
  if (project?.status === 'ABANDONED') return '请先恢复所属项目';
  return null;
}

function occurrenceUndoBlockReason(data: PlannerData, occurrence: PlannerOccurrence) {
  if (occurrence.dueDate && occurrence.dueDate < data.today) return '已超过截止日期，不能撤回';
  const parentReason = parentBlockReason(data, occurrence.goalId, occurrence.projectId);
  if (parentReason) return parentReason;
  const task = data.taskDefinitions.find((item) => item.id === occurrence.taskId);
  if (task?.currentWeekCompleted && occurrence.frequency === 'WEEKLY' && weekStart(occurrence.scheduledDate) === weekStart(data.today)) {
    return '请先撤回本周完成';
  }
  return null;
}

export function PlannerApp({ initialData, initialView = 'today', initialPlanSection = null }: {
  initialData: PlannerData;
  initialView?: View;
  initialPlanSection?: string | null;
}) {
  const [activeView, setActiveView] = useState<View>(initialView);
  const [planFocus, setPlanFocus] = useState<PlanFocus | null>(initialPlanSection ? { sectionId: initialPlanSection, returnView: null } : null);
  const [planFilter, setPlanFilter] = useState<PlanFilter>('all');
  const [data, setData] = useState(initialData);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [targetDialog, setTargetDialog] = useState<{ id?: string } | null>(null);
  const [rowFocus, setRowFocus] = useState<string | null>(null);
  const [showOverdue, setShowOverdue] = useState(false);
  const [agendaFocus, setAgendaFocus] = useState<AgendaFocus | null>(null);
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [newTaskRequest, setNewTaskRequest] = useState<NewTaskRequest | null>(null);
  const [newStructureRequest, setNewStructureRequest] = useState<NewStructureRequest | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [taskDialog, setTaskDialog] = useState<{ id: string; occurrenceId?: string } | null>(null);
  const [rescheduleOccurrenceId, setRescheduleOccurrenceId] = useState<string | null>(null);
  const [actionTarget, setActionTarget] = useState<ActionTarget | null>(null);
  const [actionError, setActionError] = useState('');
  const [acting, setActing] = useState(false);
  const [editTarget, setEditTarget] = useState<ManageTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ManageTarget | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [upcomingDays, setUpcomingDays] = useState(initialData.upcomingDays);
  const latestRefresh = useRef(0);
  useAppearance(data.theme);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const createSequence = useRef(0);

  useEffect(() => {
    const restoreViewFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const view = params.get('view');
      const sectionId = view === 'plan' ? params.get('focus') : null;
      const { plannerReturnView, plannerScrollTop, plannerRowId, plannerAgenda } = window.history.state ?? {};
      setAgendaFocus(view === 'upcoming' ? plannerAgenda ?? null : null);
      setRowFocus(typeof plannerRowId === 'string' ? plannerRowId : null);
      setActiveView(view === 'upcoming' || view === 'plan' || view === 'inbox' ? view : 'today');
      setPlanFocus(sectionId ? {
        sectionId,
        returnView: plannerReturnView === 'today' || plannerReturnView === 'upcoming' || plannerReturnView === 'inbox' ? plannerReturnView : null,
      } : null);
      if (view === 'plan') setPlanFilter('all');
      if (view !== 'plan' && typeof plannerScrollTop === 'number') {
        requestAnimationFrame(() => {
          window.scrollTo({ top: plannerScrollTop, behavior: 'instant' });
          const row = document.querySelector<HTMLElement>('main [data-jump-highlight],main [data-agenda-highlight]');
          if (!row) return;
          row.focus({ preventScroll: true });
          const rect = row.getBoundingClientRect();
          if (rect.top < 62 || rect.bottom > window.innerHeight - 86) revealTarget(row);
        });
      }
    };
    restoreViewFromUrl();
    window.addEventListener('popstate', restoreViewFromUrl);
    return () => window.removeEventListener('popstate', restoreViewFromUrl);
  }, []);

  const navigateView = (view: View, sectionId: string | null = null, sourceId?: string) => {
    if (view === activeView && !sectionId && !planFocus) return;
    const url = new URL(window.location.href);
    if (view === 'today') url.searchParams.delete('view');
    else url.searchParams.set('view', view);
    if (sectionId) url.searchParams.set('focus', sectionId);
    else url.searchParams.delete('focus');

    const returnView = sectionId ? (activeView === 'plan' ? planFocus?.returnView ?? null : activeView) : null;
    if (sectionId && activeView !== 'plan') {
      const source = activeView === 'upcoming' ? data.occurrences.find((item) => item.id === sourceId) : null;
      const date = source && nextDate(source, data.today);
      window.history.replaceState({
        ...window.history.state,
        plannerScrollTop: window.scrollY,
        plannerRowId: sourceId,
        plannerAgenda: date ? { date, occurrenceId: sourceId } : null,
      }, '');
    }
    if (view === 'plan' && activeView === 'plan' && planFocus) {
      window.history.replaceState({ plannerReturnView: returnView }, '', url);
    } else if (window.location.href !== url.href) {
      window.history.pushState({ plannerReturnView: returnView }, '', url);
    }
    if (!sectionId) window.scrollTo({ top: 0, behavior: 'instant' });
    setAgendaFocus(null);
    setRowFocus(null);
    setActiveView(view);
    setPlanFocus(sectionId ? { sectionId, returnView } : null);
    if (view === 'plan') setPlanFilter('all');
  };

  const locateInPlan = (sectionId: string, sourceId?: string) => navigateView('plan', sectionId, sourceId);

  const openNewStructure = (kind: StructureKind, parentId?: string) => {
    createSequence.current += 1;
    setNewStructureRequest({ kind, parentId, sequence: createSequence.current });
  };

  const openNewTask = (goalId?: string, projectId?: string) => {
    createSequence.current += 1;
    setNewTaskRequest({ goalId, projectId, sequence: createSequence.current });
  };

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 2600);
  }, []);

  const refresh = useCallback(async (days = upcomingDays) => {
    const requestId = ++latestRefresh.current;
    try {
      const response = await fetch(`/api/planner?days=${days}`, { cache: 'no-store' });
      const result = (await response.json()) as PlannerData & { error?: string };
      if (!response.ok) throw new Error(result.error || '无法读取事项数据');
      if (requestId !== latestRefresh.current) return;
      setData(result);
      setError('');
    } catch (fetchError) {
      if (requestId === latestRefresh.current) {
        setError(fetchError instanceof Error ? fetchError.message : '无法读取事项数据');
      }
    }
  }, [upcomingDays]);

  useEffect(() => {
    function sync() {
      if (document.visibilityState !== 'visible' || document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      void refresh();
    }
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      event.preventDefault();
      setSearchOpen(true);
    }
    const timer = window.setInterval(sync, 45000);
    const beijingTime = Date.now() + 8 * 3600_000;
    const midnight = window.setTimeout(sync, 86400_000 - beijingTime % 86400_000 + 500);
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    window.addEventListener('pageshow', sync);
    window.addEventListener('keydown', shortcut);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(timer);
      clearTimeout(midnight);
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
      window.removeEventListener('pageshow', sync);
      window.removeEventListener('keydown', shortcut);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [refresh, data.today]);

  const changeTheme = async (theme: ThemeMode) => {
    if (data.theme === theme) return;
    setData((current) => ({ ...current, theme }));
    try {
      const response = await fetch('/api/preferences', {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ theme }),
      });
      if (!response.ok) throw new Error();
      await refresh();
    } catch {
      setData((current) => ({ ...current, theme: data.theme }));
      setError('无法保存外观，请重试');
    }
  };

  const planTask = async (id: string, plannedDate: string | null) => {
    const task = data.taskDefinitions.find((item) => item.id === id);
    try {
      const response = await fetch(`/api/tasks/${id}/plan`, {
        method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ plannedDate, expectedUpdatedAt: task?.updatedAt }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || '无法保存执行日期');
      await refresh();
      setTaskDialog(null);
      showNotice(plannedDate === data.today ? '已加入今天' : plannedDate ? '已安排在 ' + shortDate(plannedDate) : '已清除执行日期');
    } catch (failure) {
      showNotice(failure instanceof Error ? failure.message : '无法保存执行日期');
      throw failure;
    }
  };

  const derived = useMemo(() => {
    const pending = data.occurrences.filter((occurrence) => occurrence.status === 'PENDING');
    const overdue = pending.filter((occurrence) => occurrence.dueDate && occurrence.dueDate < data.today);
    const today = pending.filter((occurrence) => inToday(occurrence, data.today));
    const handledToday = data.occurrences.filter((occurrence) => {
      const actionAt = occurrence.status === 'COMPLETED' ? occurrence.completedAt : occurrence.status === 'CANCELLED' ? occurrence.cancelledAt : null;
      return Boolean(actionAt && dateInTimeZone(actionAt, data.timeZone) === data.today);
    });
    const actual = handledToday.filter((item) => item.status === 'COMPLETED');
    const completedToday = actual.filter((item) => inToday(item, data.today));
    const skipped = handledToday.filter((item) => item.status === 'CANCELLED' && inToday(item, data.today));
    const handledWeeklyOccurrences = handledToday.filter((occurrence) => occurrence.frequency === 'WEEKLY' && occurrence.scheduledDate === data.today);
    const weeklyHandled = data.taskDefinitions
      .filter((task) => task.frequency === 'WEEKLY' && (task.currentWeekCompleted || handledWeeklyOccurrences.some((occurrence) => occurrence.taskId === task.id)))
      .map((task) => ({ task, occurrence: handledWeeklyOccurrences.find((occurrence) => occurrence.taskId === task.id) }));
    const otherHandled = handledToday.filter((occurrence) => occurrence.frequency !== 'WEEKLY');
    const rangeEnd = addDays(data.today, upcomingDays);
    const upcoming = pending.filter((occurrence) => {
      if (occurrence.type === 'RECURRING') return false;
      const planDate = nextDate(occurrence, data.today);
      return Boolean(planDate && planDate > data.today && planDate <= rangeEnd);
    });
    upcoming.sort((left, right) => (nextDate(left, data.today) ?? '').localeCompare(nextDate(right, data.today) ?? ''));
    const unscheduled = data.taskDefinitions.filter(isUnscheduled);
    return {
      actualCount: actual.length,
      skippedCount: skipped.length,
      overdue,
      today,
      completedToday,
      weeklyHandled,
      otherHandled,
      upcoming,
      unscheduled,
    };
  }, [data, upcomingDays]);

  const changeStatus = async (id: string, status: TaskStatus) => {
    const target = data.occurrences.find((occurrence) => occurrence.id === id);
    if (status === 'PENDING' && target) {
      const reason = occurrenceUndoBlockReason(data, target);
      if (reason) return { ok: false, error: reason };
    }
    const now = new Date().toISOString();
    latestRefresh.current += 1;
    setData((current) => ({
      ...current,
      occurrences: current.occurrences.map((occurrence) =>
        occurrence.id === id
          ? { ...occurrence, status, completedAt: status === 'COMPLETED' ? now : null, cancelledAt: status === 'CANCELLED' ? now : null }
          : occurrence,
      ),
    }));
    try {
      const response = await fetch(`/api/occurrences/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || '无法更新任务');
      showNotice(status === 'COMPLETED' ? '任务已完成，可在任务菜单中撤回' : status === 'CANCELLED' ? `${target?.type === 'RECURRING' ? '今日已跳过' : '任务已取消'}，可在任务菜单中撤回` : '任务已重新打开');
      await refresh();
      return { ok: true };
    } catch (updateError) {
      if (target) setData((current) => ({ ...current, occurrences: current.occurrences.map((item) => item.id === id ? target : item) }));
      await refresh();
      const message = updateError instanceof Error ? updateError.message : '无法更新任务';
      setError(message);
      return { ok: false, error: message };
    }
  };

  const changeUpcomingRange = (days: number) => {
    setUpcomingDays(days);
    void refresh(days);
  };

  const openCycleAction = (id: string, running: boolean) => {
    const task = data.taskDefinitions.find((item) => item.id === id);
    if (!task) return;
    setActionError('');
    setActionTarget({ kind: 'TASK', id, title: task.title, action: running ? 'RESUME' : 'STOP' });
  };

  const openCompletionAction = (kind: 'GOAL' | 'PROJECT', id: string, completed: boolean) => {
    const item = kind === 'GOAL' ? data.goals.find((goal) => goal.id === id) : data.projects.find((project) => project.id === id);
    if (!item) return;
    setActionError('');
    setActionTarget({ kind, id, title: item.title, action: completed ? 'COMPLETE' : 'REOPEN' });
  };

  const openAbandonAction = (kind: 'GOAL' | 'PROJECT', id: string, abandoned: boolean) => {
    const item = kind === 'GOAL' ? data.goals.find((goal) => goal.id === id) : data.projects.find((project) => project.id === id);
    if (!item) return;
    setActionError('');
    setActionTarget({ kind, id, title: item.title, action: abandoned ? 'ABANDON' : 'RESTORE' });
  };

  const clearOverdue = (id: string) => {
    const occurrence = data.occurrences.find((item) => item.id === id);
    if (!occurrence) return;
    setActionError('');
    setActionTarget({ kind: 'OCCURRENCE', id, title: `${occurrence.title}（${occurrence.dueDate ?? occurrence.scheduledDate}）`, action: 'CLEAR' });
  };

  const openRescheduleOverdue = (id: string) => {
    const occurrence = data.occurrences.find((item) => item.id === id);
    if (occurrence?.type === 'ONE_TIME' && occurrence.status === 'PENDING' && occurrence.dueDate && occurrence.dueDate < data.today) {
      setRescheduleOccurrenceId(id);
    }
  };

  const openWeekCompleteAction = (id: string) => {
    const task = data.taskDefinitions.find((item) => item.id === id);
    if (!task) return;
    setActionError('');
    setActionTarget({ kind: 'TASK', id, title: task.title, action: 'WEEK_COMPLETE' });
  };

  const changeWeekCompletion = async (id: string, completed: boolean) => {
    try {
      const response = await fetch(`/api/tasks/${id}/week`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ completed }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || '无法更新本周循环');
      await refresh();
      showNotice(completed ? '本周已完成，下个循环周再提醒' : '已撤销本周完成');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法更新本周循环');
    }
  };

  const performAction = async () => {
    if (!actionTarget) return;
    setActing(true);
    setActionError('');
    try {
      const endpoint = actionTarget.kind === 'OCCURRENCE' ? `/api/occurrences/${actionTarget.id}`
        : actionTarget.action === 'WEEK_COMPLETE' ? `/api/tasks/${actionTarget.id}/week`
          : actionTarget.kind === 'TASK' ? `/api/tasks/${actionTarget.id}/cycle`
          : `${manageEndpoints[actionTarget.kind]}/${actionTarget.id}/${actionTarget.action === 'ABANDON' || actionTarget.action === 'RESTORE' ? 'abandon' : 'completion'}`;
      const body = actionTarget.action === 'WEEK_COMPLETE' ? { completed: true }
        : actionTarget.kind === 'TASK' ? { running: actionTarget.action === 'RESUME' }
          : actionTarget.action === 'ABANDON' || actionTarget.action === 'RESTORE'
            ? { abandoned: actionTarget.action === 'ABANDON' }
            : { completed: actionTarget.action === 'COMPLETE' };
      const response = await fetch(endpoint, {
        method: actionTarget.action === 'CLEAR' ? 'DELETE' : actionTarget.kind === 'OCCURRENCE' ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: actionTarget.action === 'CLEAR' ? undefined : JSON.stringify(body),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || '无法完成操作');
      const notice = actionTarget.action === 'CLEAR' ? data.occurrences.find((item) => item.id === actionTarget.id)?.type === 'ONE_TIME' ? '逾期任务已删除，可从回收站恢复' : '本条循环逾期已删除'
        : actionTarget.action === 'WEEK_COMPLETE' ? '本周已完成，今日不会计为完成'
        : actionTarget.action === 'STOP' ? '循环已停止，历史实例仍保留'
        : actionTarget.action === 'RESUME' ? '循环已恢复'
          : actionTarget.action === 'COMPLETE' ? `${manageLabels[actionTarget.kind as 'GOAL' | 'PROJECT']}已确认完成`
            : actionTarget.action === 'ABANDON' ? '事项已放弃，未处理任务已取消'
              : actionTarget.action === 'RESTORE' ? '事项已恢复，原任务仍保持取消状态'
                : '事项已重新打开';
      setActionTarget(null);
      await refresh();
      showNotice(notice);
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : '无法完成操作');
    } finally {
      setActing(false);
    }
  };

  const openDelete = (target: ManageTarget) => {
    setDeleteError('');
    setDeleteTarget(target);
  };

  const deleteItem = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const response = await fetch(`${manageEndpoints[deleteTarget.kind]}/${deleteTarget.id}`, { method: 'DELETE' });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || '无法删除事项');
      const label = manageLabels[deleteTarget.kind];
      setDeleteTarget(null);
      await refresh();
      showNotice(`${label}已删除`);
    } catch (deleteFailure) {
      setDeleteError(deleteFailure instanceof Error ? deleteFailure.message : '无法删除事项');
    } finally {
      setDeleting(false);
    }
  };

  const deletingName = deleteTarget
    ? deleteTarget.kind === 'AREA' ? data.areas.find((item) => item.id === deleteTarget.id)?.name
      : deleteTarget.kind === 'GOAL' ? data.goals.find((item) => item.id === deleteTarget.id)?.title
        : deleteTarget.kind === 'PROJECT' ? data.projects.find((item) => item.id === deleteTarget.id)?.title
          : data.taskDefinitions.find((item) => item.id === deleteTarget.id)?.title
    : null;
  const deleteBlockedBy = deleteTarget
    ? deleteTarget.kind === 'AREA' ? data.goals.filter((item) => item.areaId === deleteTarget.id).length
      : deleteTarget.kind === 'GOAL' ? data.projects.filter((item) => item.goalId === deleteTarget.id).length + data.taskDefinitions.filter((item) => item.goalId === deleteTarget.id).length
        : deleteTarget.kind === 'PROJECT' ? data.taskDefinitions.filter((item) => item.projectId === deleteTarget.id).length
          : 0
    : 0;
  const planAreas = data.areas.filter((area) => area.id !== INBOX_AREA_ID);
  const activeGoals = data.goals.filter((goal) => goal.status === 'ACTIVE' && goal.id !== INBOX_GOAL_ID);
  const activeProjects = data.projects.filter((project) => project.status === 'ACTIVE');
  const editingTask = editTarget?.kind === 'TASK' ? data.taskDefinitions.find((task) => task.id === editTarget.id) : undefined;
  const instancesTask = data.taskDefinitions.find((task) => task.id === taskDialog?.id);
  const openTask = (id: string, occurrenceId?: string) => {
    if (targetDialog) {
      const target = data.taskDefinitions.find((item) => item.id === id)?.weeklyTargetId;
      if (target) setTargetDialog({ id: target });
    }
    setTaskDialog({ id, occurrenceId });
  };
  const rescheduleOccurrence = data.occurrences.find((item) => item.id === rescheduleOccurrenceId);
  const clearTargetOccurrence = actionTarget?.action === 'CLEAR' ? data.occurrences.find((item) => item.id === actionTarget.id) : null;

  const logout = async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.assign('/login');
    }
  };

  const navigation = [
    { id: 'today', label: '今日任务', shortLabel: '今日', icon: SunMedium, count: derived.today.length },
    { id: 'upcoming', label: '近期任务', shortLabel: '近期', icon: CalendarDays, count: derived.upcoming.length },
    { id: 'plan', label: '总事项安排', shortLabel: '总事项', icon: ListTree },
    { id: 'inbox', label: '收集箱', shortLabel: '收集箱', icon: Inbox },
  ] as const;
  const returnView = planFocus?.returnView;
  const returnLabel = navigation.find((item) => item.id === returnView)?.label;
  const quickSaved = async () => {
    showNotice('已存入收集箱');
    await refresh();
  };

  const createMenu = (mobile: boolean) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="新建事项"
        className={mobile
          ? 'grid size-11 place-items-center rounded-[15px] bg-primary text-primary-foreground shadow-md'
          : 'mx-1.5 mt-[35px] mb-[27px] flex h-[42px] shrink-0 items-center gap-2.5 rounded-[9px] bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90'}
      >
        <Plus className={mobile ? 'size-6' : 'size-[18px]'} />
        {!mobile && <>新建事项<ChevronDown className="ml-auto size-4" /></>}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={mobile ? 'top' : 'bottom'} align={mobile ? 'end' : 'start'} className="w-48 max-sm:[&_[role=menuitem]]:min-h-10">
        <DropdownMenuItem onClick={() => setQuickTaskOpen(true)}><Inbox />快速新增任务</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>选择事项类型</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => openNewStructure('AREA')}><Layers3 />领域</DropdownMenuItem>
          <DropdownMenuItem disabled={!planAreas.length} onClick={() => openNewStructure('GOAL')}><Target />目标</DropdownMenuItem>
          <DropdownMenuItem disabled={!activeGoals.length} onClick={() => openNewStructure('PROJECT')}><FolderKanban />项目</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!activeGoals.length} onClick={() => openNewTask()}><Check />任务</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <TaskToolsContext.Provider value={{ open: openTask, plan: planTask }}>
    <div className="planner min-h-dvh bg-background text-foreground">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar px-[17px] pt-[35px] pb-6 md:flex">
        <Brand />
        {createMenu(false)}
        <button className="planner-nav-item mb-1" onClick={() => setSearchOpen(true)}>
          <Search />搜索<kbd className="ml-auto text-xs text-muted-foreground">⌘ K</kbd>
        </button>
        <nav className="space-y-1"  aria-label="主导航">
          {navigation.map((item) => (
            <button key={item.id} className="planner-nav-item" aria-current={activeView === item.id ? 'page' : undefined}
              onClick={() => navigateView(item.id)}>
              <item.icon />{item.label}
              {'count' in item && item.count > 0 && <span className="ml-auto text-[13px] font-normal">{item.count}</span>}
            </button>
          ))}
        </nav>
        <div className="mt-7 mb-1 flex items-center justify-between pl-3.5 pr-1.5 text-xs font-medium text-muted-foreground">
          领域
          <button className="grid size-8 place-items-center rounded-md hover:bg-accent" onClick={() => openNewStructure('AREA')} aria-label="新建领域">
            <Plus className="size-4" />
          </button>
        </div>
        <div className="mb-6">
          {planAreas.map((area) => (
            <PlanLink key={area.id} sectionId={planSectionId('area', area.id)} onNavigate={locateInPlan}
              className="flex min-h-[39px] items-center gap-3 rounded-lg pr-3.5 pl-5 text-sm text-sidebar-foreground hover:bg-sidebar-accent/70">
              <span className="mr-1.5 size-[7px] shrink-0 rounded-full" style={{ background: area.color }} />
              <span className="flex-1 truncate">{area.name}</span>
              <span className="text-xs text-muted-foreground">{area.taskCount}</span>
            </PlanLink>
          ))}
          {!planAreas.length && <button className="px-3.5 py-2 text-sm text-muted-foreground" onClick={() => openNewStructure('AREA')}>创建领域</button>}
        </div>
        <div className="mt-auto"><AppearanceMenu mode={data.theme} onChange={changeTheme} /></div>
        <button className="planner-nav-item" onClick={() => setTrashOpen(true)}><Trash2 />回收站</button>
        <button className="planner-nav-item" onClick={() => void logout()} disabled={loggingOut}><LogOut />退出登录</button>
      </aside>

      <main className="pb-[calc(6rem+env(safe-area-inset-bottom))] md:ml-[232px] md:pb-0">
        <header className={`sticky top-0 z-20 flex min-h-[58px] items-center justify-between gap-2 bg-background/95 px-5 backdrop-blur md:px-10 ${returnView ? 'border-b' : 'md:hidden'}`}>
          {returnView ? (
            <Button variant="ghost" size="sm" className="-ml-2" onClick={() => window.history.back()} aria-label={`返回${returnLabel}`}>
              <ArrowLeft className="size-4" />返回{returnLabel}
            </Button>
          ) : <Brand />}
          <div className="-mr-2 flex gap-1 md:hidden">
            <button aria-label="搜索事项" className="grid size-10 place-items-center text-muted-foreground" onClick={() => setSearchOpen(true)}><Search className="size-[19px]" /></button>
            <AppearanceMenu mode={data.theme} onChange={changeTheme} compact />
            <button aria-label="收集箱"  aria-current={activeView === 'inbox' ? 'page' : undefined} onClick={() => navigateView('inbox')}
              className="grid size-10 place-items-center text-muted-foreground aria-[current=page]:text-primary"><Inbox className="size-5" /></button>
            <DropdownMenu>
              <DropdownMenuTrigger className="grid size-10 place-items-center text-muted-foreground" aria-label="更多选项"><MoreHorizontal className="size-5" /></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36 [&_[role=menuitem]]:min-h-10">
                <DropdownMenuItem onClick={() => setTrashOpen(true)}><Trash2 />回收站</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void logout()} disabled={loggingOut}><LogOut />退出登录</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1310px] px-5 pt-2 sm:px-8 md:py-10 lg:px-11 xl:pr-[59px] xl:pl-[68px] xl:pt-12">
          {error && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
              {error}<Button variant="ghost" size="sm" onClick={() => void refresh()}>重试</Button>
            </div>
          )}
          {activeView === 'today' && (
            <div className="grid items-start gap-10 min-[1120px]:grid-cols-[minmax(0,1fr)_278px] xl:gap-[72px]">
              <div className="min-w-0">
                <TodayHeading today={data.today} pending={derived.today.length} completed={derived.completedToday.length}
                  actual={derived.actualCount} skipped={derived.skippedCount} />
                <div className="mb-4 -mt-2 flex items-center justify-between gap-1 text-xs text-muted-foreground min-[1120px]:hidden">
                  <span className="sm:hidden">计划完成 {derived.completedToday.length} · 实际完成 {derived.actualCount}</span>
                  <button className="ml-auto py-1 text-primary" onClick={() => setTargetDialog({})}>本周目标 ›</button>
                </div>
                <QuickTaskInput onSaved={quickSaved} />
                <TodayView data={data} derived={derived} rowFocus={rowFocus} showOverdue={showOverdue} onToggleOverdue={() => setShowOverdue(!showOverdue)}
                  onStatusChange={changeStatus} onClearOverdue={clearOverdue} onRescheduleOverdue={openRescheduleOverdue}
                  onWeekComplete={openWeekCompleteAction} onWeekUndo={(id) => void changeWeekCompletion(id, false)}
                  onEditTask={(id) => setEditTarget({ kind: 'TASK', id })} onDeleteTask={(id) => openDelete({ kind: 'TASK', id })}
                  onCycleChange={openCycleAction} onGoToPlan={locateInPlan} />
              </div>
              <TodayRail onTargets={(id) => setTargetDialog({ id })} data={data} days={upcomingDays} upcoming={derived.upcoming}
                onOpenUpcoming={(date, occurrenceId) => { navigateView('upcoming'); setAgendaFocus(date ? { date, occurrenceId } : null); }} />
            </div>
          )}
          {activeView === 'upcoming' && (
            <UpcomingView today={data.today} days={upcomingDays} occurrences={derived.upcoming} initialFocus={agendaFocus}
              onRangeChange={changeUpcomingRange} onStatusChange={changeStatus}
              onEditTask={(id) => setEditTarget({ kind: 'TASK', id })} onDeleteTask={(id) => openDelete({ kind: 'TASK', id })}
              onGoToPlan={locateInPlan} />
          )}
          {(activeView === 'plan' || activeView === 'inbox') && (
            <>
              <h1 className="mb-5 flex min-h-[54px] items-center text-[28px] font-bold sm:mb-[27px] sm:min-h-16 sm:text-4xl">
                {activeView === 'inbox' ? '收集箱' : '总事项安排'}
              </h1>
              {activeView === 'inbox' && <QuickTaskInput onSaved={quickSaved} />}
              <PlanView
                inboxOnly={activeView === 'inbox'}
                inboxFocus={rowFocus}
                data={data}
                focus={planFocus}
                filter={activeView === 'inbox' ? 'all' : planFilter}
                onFilterChange={setPlanFilter}
                unscheduled={derived.unscheduled}
                onQuickCreate={() => setQuickTaskOpen(true)}
                onCreateArea={() => openNewStructure('AREA')}
                onCreateGoal={(areaId) => openNewStructure('GOAL', areaId)}
                onCreateProject={(goalId) => openNewStructure('PROJECT', goalId)}
                onCreateTask={(goalId, projectId) => openNewTask(goalId, projectId)}
                onEdit={setEditTarget}
                onDelete={openDelete}
                onCycleChange={openCycleAction}
                onWeekCompletionChange={(id, completed) => void changeWeekCompletion(id, completed)}
                onCompletionChange={openCompletionAction}
                onAbandonChange={openAbandonAction}
                onOpenInstances={openTask}
              />
            </>
          )}
        </div>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between border-t bg-background/95 px-[22px] pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden" aria-label="移动端主导航">
        {navigation.filter((item) => item.id !== 'inbox').map((item) => (
          <button key={item.id} onClick={() => navigateView(item.id)} aria-current={activeView === item.id ? 'page' : undefined}
            className="grid min-h-12 min-w-11 place-items-center gap-1 text-[11px] text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary">
            <item.icon className="size-[21px]" />{item.shortLabel}
          </button>
        ))}
        {createMenu(true)}
      </nav>

      {notice ? (
        <output className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-950 px-4 py-2 text-sm font-medium text-white shadow-xl md:bottom-8" aria-live="polite">
          {notice}
        </output>
      ) : null}

      {searchOpen && <PlannerSearch data={data} onClose={() => setSearchOpen(false)} onPlan={locateInPlan} onTask={openTask} />}
      {targetDialog && !instancesTask && <WeeklyTargetDialog data={data} initialTargetId={targetDialog.id}
        onClose={() => setTargetDialog(null)} onSaved={refresh} />}
      <PlannerWebMcpTools data={data} onRefresh={refresh} onNotice={showNotice} />
      {quickTaskOpen ? (
        <QuickTaskDialog
          onClose={() => setQuickTaskOpen(false)}
          onSaved={refresh}
          onViewInbox={(id) => {
            setQuickTaskOpen(false);
            navigateView('inbox');
            setRowFocus(id);
          }}
        />
      ) : null}
      {(['AREA', 'GOAL', 'PROJECT'] as const).map((kind) => (
        <CreateStructureDialog
          key={`${kind}-${newStructureRequest?.kind === kind ? newStructureRequest.sequence : 'closed'}-${data.areas.map((area) => area.id).join('-')}-${data.goals.map((goal) => goal.id).join('-')}`}
          kind={kind}
          open={newStructureRequest?.kind === kind}
          onOpenChange={(open) => { if (!open) setNewStructureRequest(null); }}
          areas={planAreas}
          goals={activeGoals}
          today={data.today}
          initialAreaId={kind === 'GOAL' ? newStructureRequest?.parentId : undefined}
          initialGoalId={kind === 'PROJECT' ? newStructureRequest?.parentId : undefined}
          onCreated={async () => {
            await refresh();
            showNotice(`${kind === 'AREA' ? '领域' : kind === 'GOAL' ? '目标' : '项目'}已创建`);
          }}
        />
      ))}
      <CreateTaskDialog
        weeklyTargets={data.weeklyTargets}
        key={`task-${newTaskRequest?.sequence ?? 'closed'}-${data.goals.map((goal) => goal.id).join('-')}-${data.projects.map((project) => project.id).join('-')}`}
        open={Boolean(newTaskRequest)}
        onOpenChange={(open) => { if (!open) setNewTaskRequest(null); }}
        goals={activeGoals}
        areas={data.areas}
        projects={activeProjects}
        today={data.today}
        initialGoalId={newTaskRequest?.goalId}
        initialProjectId={newTaskRequest?.projectId}
        onCreated={async () => {
          await refresh();
          showNotice('任务已创建');
        }}
      />
      {editTarget?.kind !== 'TASK' && editTarget ? (
        <CreateStructureDialog
          key={`edit-${editTarget.kind}-${editTarget.id}`}
          kind={editTarget.kind}
          open
          onOpenChange={(open) => { if (!open) setEditTarget(null); }}
          editing={editTarget.kind === 'AREA' ? data.areas.find((item) => item.id === editTarget.id) as AreaSummary
            : editTarget.kind === 'GOAL' ? data.goals.find((item) => item.id === editTarget.id) as GoalSummary
              : data.projects.find((item) => item.id === editTarget.id) as ProjectSummary}
          areas={planAreas}
          goals={activeGoals}
          today={data.today}
          onCreated={async () => {
            setEditTarget(null);
            await refresh();
            showNotice(`${manageLabels[editTarget.kind]}已修改`);
          }}
        />
      ) : null}
      {editTarget?.kind === 'TASK' ? (
        <CreateTaskDialog
          weeklyTargets={data.weeklyTargets}
          key={`edit-task-${editTarget.id}`}
          open
          onOpenChange={(open) => { if (!open) setEditTarget(null); }}
          editing={editingTask}
          scheduleLocked={editingTask?.type === 'RECURRING'
            && data.occurrences.some((item) => item.taskId === editTarget.id && (item.scheduledDate <= data.today || item.status !== 'PENDING'))}
          goals={editingTask?.goalId === INBOX_GOAL_ID ? data.goals.filter((goal) => goal.status === 'ACTIVE') : activeGoals}
          areas={data.areas}
          projects={activeProjects}
          today={data.today}
          onCreated={async () => {
            setEditTarget(null);
            await refresh();
            showNotice('任务已修改');
          }}
        />
      ) : null}
      {instancesTask ? <TaskInstancesDialog
        key={instancesTask.id}
        task={instancesTask}
        occurrenceId={taskDialog?.occurrenceId}
        latest={minDate(
          data.areas.find((item) => item.id === data.goals.find((goal) => goal.id === instancesTask.goalId)?.areaId)?.ownDueDate,
          data.goals.find((goal) => goal.id === instancesTask.goalId)?.ownDueDate,
          data.projects.find((project) => project.id === instancesTask.projectId)?.ownDueDate,
        )}
        onEdit={() => { setTargetDialog(null); setTaskDialog(null); setEditTarget({ kind: 'TASK', id: instancesTask.id }); }}
        path={taskPath(data, instancesTask)}
        occurrences={data.occurrences.filter((item) => item.taskId === instancesTask.id)}
        parentBlockedReason={parentBlockReason(data, instancesTask.goalId, instancesTask.projectId)}
        onClose={() => setTaskDialog(null)}
        onStatusChange={changeStatus}
        onClearOverdue={clearOverdue}
        onRescheduleOverdue={openRescheduleOverdue}
        onGoToPlan={(sectionId) => {
          setTargetDialog(null);
          setTaskDialog(null);
          locateInPlan(sectionId, taskDialog?.occurrenceId ?? instancesTask.id);
        }}
        today={data.today}
      /> : null}
      {rescheduleOccurrence ? <RescheduleOverdueDialog
        key={rescheduleOccurrence.id}
        occurrence={rescheduleOccurrence}
        today={data.today}
        parentBlockedReason={parentBlockReason(data, rescheduleOccurrence.goalId, rescheduleOccurrence.projectId)}
        onClose={() => setRescheduleOccurrenceId(null)}
        onSaved={async () => {
          setRescheduleOccurrenceId(null);
          await refresh();
          showNotice('截止日期已更新，任务仍待处理');
        }}
        onGoToPlan={(sectionId) => { setRescheduleOccurrenceId(null); locateInPlan(sectionId, rescheduleOccurrence.id); }}
      /> : null}
      <TrashDialog open={trashOpen} onOpenChange={setTrashOpen} onRestored={async (kind) => {
        await refresh();
        showNotice(`${manageLabels[kind]}已恢复`);
      }} />
      <AlertDialog open={Boolean(actionTarget)} onOpenChange={(open) => { if (!open && !acting) setActionTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{actionTarget?.action === 'CLEAR' ? clearTargetOccurrence?.type === 'ONE_TIME' ? '删除逾期任务' : '删除本条循环逾期' : actionTarget?.action === 'WEEK_COMPLETE' ? '确认本周完成' : actionTarget?.action === 'STOP' ? '停止循环' : actionTarget?.action === 'RESUME' ? '恢复循环' : actionTarget?.action === 'COMPLETE' ? '确认完成' : actionTarget?.action === 'ABANDON' ? '放弃' : actionTarget?.action === 'RESTORE' ? '恢复' : '重新打开'}“{actionTarget?.title ?? ''}”？</AlertDialogTitle>
            <AlertDialogDescription>
              {actionTarget?.action === 'CLEAR' ? '清理后这条逾期不再显示。普通任务可从回收站恢复；循环任务的单次记录无法恢复。'
                : actionTarget?.action === 'WEEK_COMPLETE' ? '这会记为一次周级完成成果，本周剩余日期不再提醒；不会自动完成今天，也不会清理原有逾期。可在“本周循环”撤回。'
                : actionTarget?.action === 'STOP' ? '停止后不再生成未来实例；已发生、已完成和逾期的实例都会保留。尚未发生的待办会撤下。'
                : actionTarget?.action === 'RESUME' ? '恢复后将继续按原规则生成实例；请确认上层时间边界仍然合适。'
                  : actionTarget?.action === 'COMPLETE' ? '确认后项目或目标将标记为已完成，并锁定结构修改；需要时可以重新打开。'
                    : actionTarget?.action === 'ABANDON' ? '放弃后，所有未处理任务会取消，循环将停止；已完成的历史会保留。以后可恢复上层事项，但任务不会自动重新打开。'
                      : actionTarget?.action === 'RESTORE' ? '恢复后上层事项重新进入进行中；被取消的任务仍保持取消，需要逐项重新打开。'
                    : actionTarget?.kind === 'PROJECT' ? '重新打开项目后可以继续处理任务；若所属目标已完成，必须先手动重新打开目标。'
                        : '重新打开后可继续编辑或添加任务。'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError ? <p className="text-sm text-destructive" role="alert">{actionError}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={acting}>取消</AlertDialogCancel>
            <AlertDialogAction disabled={acting} onClick={() => void performAction()}>{acting ? '处理中…' : '确认'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除{deleteTarget ? manageLabels[deleteTarget.kind] : '事项'}“{deletingName ?? ''}”？</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteBlockedBy
                ? `此事项还有 ${deleteBlockedBy} 个下级事项。请先删除或转移它们，才能删除当前事项。`
                : deleteTarget?.kind === 'TASK'
                  ? '删除后任务及其全部循环实例会从界面隐藏，包括已完成记录；之后可从回收站恢复。'
                  : '删除后此事项会从界面隐藏，之后可从回收站恢复。'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? <p className="text-sm text-destructive" role="alert">{deleteError}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deleting || Boolean(deleteBlockedBy)} onClick={() => void deleteItem()}>
              {deleting ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </TaskToolsContext.Provider>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2 text-[17px] font-bold tracking-widest md:mx-[11px] md:gap-3 md:text-[21px]">
      <Image src="/app-icon.png" alt="" width={35} height={35} unoptimized
        className="size-7 rounded-lg shadow-[0_3px_8px_#194fce23] md:size-[35px] md:rounded-[11px]" />
      序时
    </div>
  );
}

function TodayView({
  data, derived, rowFocus, showOverdue, onToggleOverdue, onStatusChange, onClearOverdue, onRescheduleOverdue,
  onWeekComplete, onWeekUndo, onEditTask, onDeleteTask, onCycleChange, onGoToPlan,
}: {
  data: PlannerData;
  derived: {
    overdue: PlannerOccurrence[];
    today: PlannerOccurrence[];
    weeklyHandled: Array<{ task: TaskDefinitionSummary; occurrence?: PlannerOccurrence }>;
    otherHandled: PlannerOccurrence[];
  };
  rowFocus: string | null;
  showOverdue: boolean;
  onToggleOverdue: () => void;
  onStatusChange: (id: string, status: TaskStatus) => void;
  onClearOverdue: (id: string) => void;
  onRescheduleOverdue: (id: string) => void;
  onWeekComplete: (id: string) => void;
  onWeekUndo: (id: string) => void;
  onEditTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onCycleChange: (id: string, running: boolean) => void;
  onGoToPlan: (sectionId: string, sourceId?: string) => void;
}) {
  const hasOtherIntervals = derived.today.some((item) => item.frequency === 'WEEKLY' || (item.interval ?? 1) > 1);
  const pendingGroups = [
    { title: '今天截止', tasks: derived.today.filter((item) => item.type === 'ONE_TIME' && item.dueDate === data.today) },
    { title: '计划执行', tasks: derived.today.filter((item) => item.type === 'ONE_TIME' && item.dueDate !== data.today) },
    { title: hasOtherIntervals ? '循环任务' : '每日循环', tasks: derived.today.filter((item) => item.type === 'RECURRING') },
  ];
  const handledGroups = [
    { title: '已完成', tasks: derived.otherHandled.filter((item) => item.status === 'COMPLETED') },
    { title: '已跳过或取消', tasks: derived.otherHandled.filter((item) => item.status === 'CANCELLED') },
  ];

  function taskRow(occurrence: PlannerOccurrence, mode: 'PENDING' | 'HANDLED' | 'OVERDUE') {
    const editable = canManageDefinition(data, occurrence);
    const weekActive = occurrence.frequency === 'WEEKLY' && occurrence.definitionStatus === 'ACTIVE'
      && !data.taskDefinitions.find((task) => task.id === occurrence.taskId)?.currentWeekCompleted;
    return (
      <TaskRow
        key={occurrence.id}
        occurrence={occurrence}
        today={data.today}
        todayMode={mode === 'OVERDUE' ? undefined : mode}
        onStatusChange={onStatusChange}
        returnHighlight={rowFocus === occurrence.id}
        onGoToPlan={(sectionId) => onGoToPlan(sectionId, occurrence.id)}
        onEditTask={editable ? onEditTask : undefined}
        onDeleteTask={editable ? onDeleteTask : undefined}
        onCycleChange={editable ? onCycleChange : undefined}
        onClearOverdue={mode === 'OVERDUE' ? onClearOverdue : undefined}
        onRescheduleOverdue={mode === 'OVERDUE' ? onRescheduleOverdue : undefined}
        onWeekComplete={mode === 'PENDING' && weekActive ? onWeekComplete : undefined}
        undoBlockedReason={mode === 'HANDLED' ? occurrenceUndoBlockReason(data, occurrence) : null}
      />
    );
  }

  return (
    <>
      {derived.overdue.length > 0 && (
        <section>
          <button onClick={onToggleOverdue} aria-expanded={showOverdue}
            className="flex h-[43px] w-full items-center gap-2.5 rounded-[9px] bg-[#fff4ef] dark:bg-[#38252a] dark:hover:bg-[#482f34] px-3.5 text-[13px] font-medium text-[#b44730] dark:text-[#ffb59f] hover:bg-orange-100/60">
            <ClockAlert className="size-4" />{derived.overdue.length} 项已逾期
            <span className="ml-auto text-xs">{showOverdue ? '收起' : '展开'}</span>
            <ChevronDown className={`size-3.5 transition-transform ${showOverdue ? 'rotate-180' : ''}`} />
          </button>
          {showOverdue && (
            <div className="divide-y">
              {derived.overdue.some((item) => item.type === 'RECURRING') && (
                <p className="py-3 text-xs text-muted-foreground">每个循环任务最多保留 16 条逾期记录，超出后自动清理最早一条。</p>
              )}
              {derived.overdue.map((item) => taskRow(item, 'OVERDUE'))}
            </div>
          )}
        </section>
      )}

      {pendingGroups.map(({ title, tasks }) => tasks.length > 0 && (
        <section key={title} className="mt-6 sm:mt-8">
          <h2 className="mb-1 flex items-center gap-3 text-[15px] font-semibold sm:text-base">
            {title}<span className="text-[13px] font-normal text-muted-foreground">{tasks.length}</span>
          </h2>
          <div className="divide-y">{tasks.map((item) => taskRow(item, 'PENDING'))}</div>
        </section>
      ))}

      {!derived.today.length && (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Check className="size-5 text-primary" />{derived.overdue.length ? '今天没有其他待办' : '今日待办已清空'}
        </div>
      )}

      {derived.weeklyHandled.length > 0 && (
        <section className="mt-6">
          <h2 className="font-semibold text-muted-foreground">本周循环</h2>
          <div className="divide-y">
            {derived.weeklyHandled.map(({ task, occurrence }) => {
              const parentReason = parentBlockReason(data, task.goalId, task.projectId);
              return (
                <WeeklyHandledCard
                  key={task.id}
                  task={task}
                  occurrence={occurrence}
                  path={taskPath(data, task)}
                  weekCompleteBlockedReason={task.definitionStatus !== 'ACTIVE' ? '请先恢复循环任务' : parentReason}
                  weekUndoBlockedReason={parentReason}
                  todayUndoBlockedReason={occurrence ? occurrenceUndoBlockReason(data, occurrence) : null}
                  onCompleteWeek={() => onWeekComplete(task.id)}
                  onUndoWeek={() => onWeekUndo(task.id)}
                  onUndoToday={() => { if (occurrence) onStatusChange(occurrence.id, 'PENDING'); }}
                  returnHighlight={rowFocus === (occurrence?.id ?? task.id)}
                  onGoToPlan={(sectionId) => onGoToPlan(sectionId, occurrence?.id ?? task.id)}
                />
              );
            })}
          </div>
        </section>
      )}
      {handledGroups.map(({ title, tasks }) => tasks.length > 0 && (
        <details key={title} open className="group mt-6 text-muted-foreground sm:mt-8">
          <summary className="mb-1 flex w-fit list-none items-center gap-3 text-[15px] font-semibold sm:text-base">
            {title}<span className="text-[13px] font-normal">{tasks.length}</span>
            <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
          </summary>
          <div className="divide-y">{tasks.map((item) => taskRow(item, 'HANDLED'))}</div>
        </details>
      ))}
    </>
  );
}

function PlanView({
  inboxOnly,
  inboxFocus,
  data,
  focus,
  filter,
  onFilterChange,
  unscheduled,
  onQuickCreate,
  onCreateArea,
  onCreateGoal,
  onCreateProject,
  onCreateTask,
  onEdit,
  onDelete,
  onCycleChange,
  onWeekCompletionChange,
  onCompletionChange,
  onAbandonChange,
  onOpenInstances,
}: {
  data: PlannerData;
  inboxOnly: boolean;
  inboxFocus: string | null;
  focus: PlanFocus | null;
  filter: PlanFilter;
  onFilterChange: (filter: PlanFilter) => void;
  unscheduled: TaskDefinitionSummary[];
  onQuickCreate: () => void;
  onCreateArea: () => void;
  onCreateGoal: (areaId: string) => void;
  onCreateProject: (goalId: string) => void;
  onCreateTask: (goalId: string, projectId?: string) => void;
  onEdit: (target: ManageTarget) => void;
  onDelete: (target: ManageTarget) => void;
  onCycleChange: (id: string, running: boolean) => void;
  onWeekCompletionChange: (id: string, completed: boolean) => void;
  onCompletionChange: (kind: 'GOAL' | 'PROJECT', id: string, completed: boolean) => void;
  onAbandonChange: (kind: 'GOAL' | 'PROJECT', id: string, abandoned: boolean) => void;
  onOpenInstances: (id: string) => void;
}) {
  const tree = useRef<HTMLElement>(null);
  const branches = () => tree.current?.querySelectorAll('details') ?? [];
  function toggleAll(open: boolean) {
    for (const branch of branches()) branch.open = open;
  }
  useLayoutEffect(() => {
    if (inboxOnly || filter === 'unscheduled') return;
    const container = tree.current;
    const storageKey = 'xushi:collapsed:' + filter;
    try {
      const collapsed = new Set(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
      for (const branch of branches()) {
        branch.open = !collapsed.has(branch.firstElementChild?.id);
      }
    } catch {
      // Browsing with storage disabled still supports folding.
    }
    const save = () => {
      if (!container) return;
      const collapsed = Array.from(container.querySelectorAll('details:not([open])'), (item) => item.firstElementChild?.id);
      try { localStorage.setItem(storageKey, JSON.stringify(collapsed)); } catch { return; }
    };
    container?.addEventListener('toggle', save, true);
    return () => container?.removeEventListener('toggle', save, true);
  }, [filter, inboxOnly]);

  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(focus.sectionId);
      if (!target?.hasAttribute('data-plan-target')) return;
      for (let details = target.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
        details.open = true;
      }
      revealTarget(target);
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  const targetProps = (id: string) => ({
    id,
    'data-plan-target': '',
    'data-plan-highlight': focus?.sectionId === id ? '' : undefined,
  });
  const undatedCount = data.goals.filter((goal) => goal.id !== INBOX_GOAL_ID && !goal.ownDueDate).length
    + data.projects.filter((project) => !project.ownDueDate).length
    + data.taskDefinitions.filter((task) => task.type === 'ONE_TIME' ? !task.ownDueDate : !task.ownEndDate).length;
  const areas = inboxOnly ? [] : data.areas.filter((area) => area.id !== INBOX_AREA_ID);
  const visibleTask = (task: TaskDefinitionSummary) => filter === 'all' || (task.type === 'ONE_TIME' ? !task.ownDueDate : !task.ownEndDate);
  const inboxTasks = data.taskDefinitions.filter((task) => task.goalId === INBOX_GOAL_ID && visibleTask(task)).reverse();

  return (
    <section ref={tree}>
      {!inboxOnly && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          <Button variant={filter === 'all' ? 'default' : 'outline'} size="sm" onClick={() => onFilterChange('all')}>全部事项</Button>
          <Button variant={filter === 'unscheduled' ? 'default' : 'outline'} size="sm" onClick={() => onFilterChange('unscheduled')}>待安排 {unscheduled.length}</Button>
          <Button variant={filter === 'undated' ? 'default' : 'outline'} size="sm" onClick={() => onFilterChange('undated')}>无截止日 {undatedCount}</Button>
          {filter !== 'unscheduled' && <div className="ml-auto flex text-xs text-muted-foreground">
            <button className="px-2 py-2 hover:text-primary" onClick={() => toggleAll(true)}>全部展开</button>
            <button className="px-2 py-2 hover:text-primary" onClick={() => toggleAll(false)}>全部折叠</button>
          </div>}
        </div>
      )}
      {filter === 'unscheduled' ? (
        <div className="divide-y">
          {!unscheduled.length && <p className="py-10 text-center text-sm text-muted-foreground">所有普通待办都已安排日期</p>}
          {unscheduled.map((task) => (
            <PlanTaskRow key={task.id} task={task} today={data.today} endDate={null}
              onEdit={() => onEdit({ kind: 'TASK', id: task.id })} onDelete={() => onDelete({ kind: 'TASK', id: task.id })}
              onWeekCompletionChange={onWeekCompletionChange} onViewInstances={() => onOpenInstances(task.id)} />
          ))}
        </div>
      ) : (
        <>
      {filter === 'undated' && undatedCount === 0 ? (
        <Empty className="mb-5 border border-dashed border-border bg-card py-12"><EmptyHeader><EmptyMedia variant="icon"><Check /></EmptyMedia><EmptyTitle>都已安排结束日期</EmptyTitle><EmptyDescription>目标、项目和任务均已设置自己的时间边界。</EmptyDescription></EmptyHeader></Empty>
      ) : null}

      <div className="space-y-5">
        <section aria-label="收集箱任务">
          {!inboxOnly && <header {...targetProps(planSectionId('area', INBOX_AREA_ID))} tabIndex={-1} className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-3 sm:px-4">
            <h2 id="inbox-title" className="flex items-center gap-2 font-bold"><Inbox className="size-4 text-primary" />收集箱</h2>
            <Button variant="outline" size="sm" onClick={onQuickCreate}><Plus className="size-3.5" />快速新增任务</Button>
          </header>}
          {inboxTasks.length ? (
            <div className="divide-y sm:px-3">
              {inboxTasks.map((task) => (
                <PlanTaskRow
                  key={task.id}
                  task={task}
                  highlighted={inboxOnly && inboxFocus === task.id}
                  today={data.today}
                  endDate={task.type === 'RECURRING' ? task.ownEndDate : task.ownDueDate}
                  onEdit={() => onEdit({ kind: 'TASK', id: task.id })}
                  onDelete={() => onDelete({ kind: 'TASK', id: task.id })}
                  onCycleChange={onCycleChange}
                  onWeekCompletionChange={onWeekCompletionChange}
                  onViewInstances={() => onOpenInstances(task.id)}
                />
              ))}
            </div>
          ) : <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">{filter === 'all' ? '快速记下的任务会显示在这里。' : '收集箱里没有未安排日期的任务。'}</p>}
        </section>
        {!inboxOnly && !areas.length && filter === 'all' ? (
          <Empty className="border border-dashed border-border bg-card py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Layers3 /></EmptyMedia>
              <EmptyTitle>从第一个领域开始</EmptyTitle>
              <EmptyDescription>领域是目标、项目和任务的最上层归类，例如工作、健康或个人成长。</EmptyDescription>
            </EmptyHeader>
            <Button className="mt-2 rounded-xl" onClick={onCreateArea}><Plus className="size-4" />创建领域</Button>
          </Empty>
        ) : null}
        {areas.map((area) => {
          const areaGoals = data.goals.filter((goal) => goal.areaId === area.id);
          const hasUndatedItems = areaGoals.some((goal) => !goal.ownDueDate
            || data.projects.some((project) => project.goalId === goal.id && !project.ownDueDate)
            || data.taskDefinitions.some((task) => task.goalId === goal.id && visibleTask(task)));
          if (filter === 'undated' && !hasUndatedItems) return null;
          return (
            <section key={area.id} className="min-w-0">
              <div className="relative">
                <div className="absolute top-4 right-1 z-10 flex items-center gap-1">
                  <Button variant="outline" size="sm" className="h-8 rounded-lg px-2.5" onClick={() => onCreateGoal(area.id)} aria-label={`在${area.name}下创建目标`}>
                    <Plus className="size-3.5" />目标
                  </Button>
                  <ManageMenu label={area.name} onEdit={() => onEdit({ kind: 'AREA', id: area.id })} onDelete={() => onDelete({ kind: 'AREA', id: area.id })} />
                </div>
                <details open className="group/area">
                  <summary {...targetProps(planSectionId('area', area.id))}
                    className="flex list-none items-center gap-2 rounded-lg py-3 pr-[110px] pl-3 sm:gap-3 sm:pl-4"
                    style={{ backgroundColor: `color-mix(in srgb, ${area.color} 7%, var(--card))` }}>
                    <span className="size-3 shrink-0 rounded-full" style={{ background: area.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold [overflow-wrap:anywhere]">{area.name}</span>
                      <span className="block text-xs text-muted-foreground">{timeStatusLabel(area.startDate, area.ownDueDate, data.today, 'MONTH')}</span>
                    </span>
                    <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{area.taskCount} 项任务</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open/area:rotate-90" />
                  </summary>
                  <div className="divide-y">
                    {!areaGoals.length ? <p className="px-5 py-5 text-sm text-muted-foreground">暂无目标，点击上方“目标”开始规划。</p> : null}
                    {areaGoals.map((goal) => {
                      const goalEnd = minDate(area.ownDueDate, goal.ownDueDate);
                      const directTasks = data.taskDefinitions.filter((task) => task.goalId === goal.id && !task.projectId && visibleTask(task));
                      const goalProjects = data.projects.filter((project) => project.goalId === goal.id);
                      const visibleProjects = filter === 'all'
                        ? goalProjects
                        : goalProjects.filter((project) => !project.ownDueDate || data.taskDefinitions.some((task) => task.projectId === project.id && visibleTask(task)));
                      if (filter === 'undated' && goal.ownDueDate && !directTasks.length && !visibleProjects.length) return null;
                      return (
                        <details key={goal.id} open className="group/goal relative">
                          <summary {...targetProps(planSectionId('goal', goal.id))} className="flex list-none items-center gap-2 py-4 pr-11 pl-2 hover:bg-muted/50 sm:gap-3 sm:pl-4">
                            <span className="grid size-5 shrink-0 place-items-center text-primary"><Target className="size-[18px]" /></span>
                            <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="min-w-0 text-[15px] font-semibold [overflow-wrap:anywhere]">{goal.title}</span><LifecycleBadge status={goal.status} />{goal.status === 'ACTIVE' && goal.canComplete ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">待确认完成</span> : null}</span><span className="mt-0.5 block text-xs text-muted-foreground">{goal.ownDueDate ? `${shortDate(goal.ownDueDate)} 截止` : '未设置目标截止日期'}{goal.status === 'ACTIVE' ? ` · ${timeStatusLabel(goal.startDate, goalEnd, data.today, 'MONTH')}` : ''}</span></span>
                            <ChevronRight className="size-4 text-muted-foreground transition-transform group-open/goal:rotate-90" />
                          </summary>
                          <div className="absolute top-3 right-1"><ManageMenu label={goal.title} onEdit={goal.status === 'ACTIVE' ? () => onEdit({ kind: 'GOAL', id: goal.id }) : undefined} onDelete={() => onDelete({ kind: 'GOAL', id: goal.id })} actions={goal.status === 'COMPLETED' ? [{ label: '重新打开目标', icon: RotateCcw, onClick: () => onCompletionChange('GOAL', goal.id, false) }] : goal.status === 'ABANDONED' ? [{ label: '恢复目标', icon: RotateCcw, onClick: () => onAbandonChange('GOAL', goal.id, false) }] : [...(goal.canComplete ? [{ label: '确认完成目标', icon: Check, onClick: () => onCompletionChange('GOAL', goal.id, true) }] : []), { label: '放弃目标', icon: Ban, onClick: () => onAbandonChange('GOAL', goal.id, true) }]} /></div>
                          <div className="ml-4 border-l pb-4 pl-2 sm:ml-[26px] sm:pl-5">
                            {goal.status === 'COMPLETED' ? <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5"><span className="text-sm text-emerald-900">目标已确认完成；如需撤回下级任务，请先手动重新打开目标。</span><Button size="sm" variant="outline" onClick={() => onCompletionChange('GOAL', goal.id, false)}>重新打开目标</Button></div> : null}
                            {goal.canComplete ? <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5"><span className="text-sm font-medium text-emerald-900">目标的下级事项已处理，可以确认完成。</span><Button size="sm" onClick={() => onCompletionChange('GOAL', goal.id, true)}>确认完成目标</Button></div> : null}
                            {directTasks.length ? <div className="divide-y">{directTasks.map((task) => <PlanTaskRow key={task.id} task={task} today={data.today} endDate={task.type === 'RECURRING' ? minDate(task.ownEndDate, goalEnd) : task.ownDueDate} weekUndoBlockedReason={parentBlockReason(data, task.goalId, task.projectId)} onEdit={goal.status === 'ACTIVE' ? () => onEdit({ kind: 'TASK', id: task.id }) : undefined} onDelete={goal.status === 'ACTIVE' ? () => onDelete({ kind: 'TASK', id: task.id }) : undefined} onCycleChange={goal.status === 'ACTIVE' ? onCycleChange : undefined} onWeekCompletionChange={onWeekCompletionChange} onViewInstances={() => onOpenInstances(task.id)} />)}</div> : null}
                            <div className="space-y-3">
                              {visibleProjects.map((project) => {
                                const projectEnd = minDate(goalEnd, project.ownDueDate);
                                const projectTasks = data.taskDefinitions.filter((task) => task.projectId === project.id && visibleTask(task));
                                return (
                                  <details key={project.id} open className="group/project relative">
                                    <summary {...targetProps(planSectionId('project', project.id))} className="flex list-none items-center gap-2 py-3 pr-11 pl-1.5 hover:bg-muted/50 sm:gap-3">
                                      <FolderKanban className="size-[18px] shrink-0 text-primary" />
                                      <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{project.title}</span><LifecycleBadge status={project.status} />{project.status === 'ACTIVE' && project.canComplete ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">待确认完成</span> : null}</span><span className="mt-0.5 block text-xs text-muted-foreground">{project.ownDueDate ? `${shortDate(project.ownDueDate)} 截止` : '跟随目标时间边界'}{project.status === 'ACTIVE' ? ` · ${timeStatusLabel(project.startDate, projectEnd, data.today, 'WEEK')}` : ''}</span></span>
                                      <Badge variant="secondary" className="hidden rounded-full sm:inline-flex">{projectTasks.length}</Badge>
                                      <ChevronRight className="size-4 text-muted-foreground transition-transform group-open/project:rotate-90" />
                                    </summary>
                                    <div className="absolute top-2 right-1"><ManageMenu label={project.title} onEdit={project.status === 'ACTIVE' && goal.status === 'ACTIVE' ? () => onEdit({ kind: 'PROJECT', id: project.id }) : undefined} onDelete={() => onDelete({ kind: 'PROJECT', id: project.id })} actions={goal.status !== 'ACTIVE' ? [] : project.status === 'COMPLETED' ? [{ label: '重新打开项目', icon: RotateCcw, onClick: () => onCompletionChange('PROJECT', project.id, false) }] : project.status === 'ABANDONED' ? [{ label: '恢复项目', icon: RotateCcw, onClick: () => onAbandonChange('PROJECT', project.id, false) }] : [...(project.canComplete ? [{ label: '确认完成项目', icon: Check, onClick: () => onCompletionChange('PROJECT', project.id, true) }] : []), { label: '放弃项目', icon: Ban, onClick: () => onAbandonChange('PROJECT', project.id, true) }]} /></div>
                                    <div className="ml-3.5 divide-y border-l pl-2 sm:pl-5">
                                      {project.status === 'COMPLETED' ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5"><span className="text-sm text-emerald-900">{goal.status === 'ACTIVE' ? '项目已确认完成；撤回任务前请先重新打开项目。' : '所属目标已完成，请先手动重新打开目标，再重新打开项目。'}</span>{goal.status === 'ACTIVE' ? <Button size="sm" variant="outline" onClick={() => onCompletionChange('PROJECT', project.id, false)}>重新打开项目</Button> : null}</div> : null}
                                      {project.canComplete ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5"><span className="text-sm font-medium text-emerald-900">项目任务已处理，可以确认完成。</span><Button size="sm" onClick={() => onCompletionChange('PROJECT', project.id, true)}>确认完成项目</Button></div> : null}
                                      {projectTasks.map((task) => <PlanTaskRow key={task.id} task={task} today={data.today} endDate={task.type === 'RECURRING' ? minDate(task.ownEndDate, projectEnd) : task.ownDueDate} weekUndoBlockedReason={parentBlockReason(data, task.goalId, task.projectId)} onEdit={project.status === 'ACTIVE' && goal.status === 'ACTIVE' ? () => onEdit({ kind: 'TASK', id: task.id }) : undefined} onDelete={project.status === 'ACTIVE' && goal.status === 'ACTIVE' ? () => onDelete({ kind: 'TASK', id: task.id }) : undefined} onCycleChange={project.status === 'ACTIVE' && goal.status === 'ACTIVE' ? onCycleChange : undefined} onWeekCompletionChange={onWeekCompletionChange} onViewInstances={() => onOpenInstances(task.id)} />)}
                                      {project.status === 'ACTIVE' && goal.status === 'ACTIVE' ? <Button variant="ghost" size="sm" className="rounded-lg text-primary" onClick={() => onCreateTask(goal.id, project.id)}><Plus className="size-3.5" />添加任务</Button> : null}
                                    </div>
                                  </details>
                                );
                              })}
                            </div>
                            {goal.status === 'ACTIVE' ? <div className="mt-2 flex flex-wrap gap-1"><Button variant="ghost" size="sm" className="rounded-lg text-primary" onClick={() => onCreateProject(goal.id)}><Plus className="size-3.5" />添加项目</Button><Button variant="ghost" size="sm" className="rounded-lg text-primary" onClick={() => onCreateTask(goal.id)}><Plus className="size-3.5" />添加任务</Button></div> : null}
                          </div>
                        </details>
                      );
                    })}
                  </div>
                </details>
              </div>
            </section>
          );
        })}
      </div>
        </>
      )}
    </section>
  );
}

function LifecycleBadge({ status }: { status: GoalSummary['status'] }) {
  const tone = status === 'ACTIVE' ? 'bg-accent text-accent-foreground' : status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700';
  const label = status === 'ACTIVE' ? '进行中' : status === 'COMPLETED' ? '已完成' : '已放弃';
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`}>{label}</span>;
}

function PlanTaskRow({ task, highlighted, today, endDate, weekUndoBlockedReason, onEdit, onDelete, onCycleChange, onWeekCompletionChange, onViewInstances }: { task: TaskDefinitionSummary; highlighted?: boolean; today: string; endDate: string | null; weekUndoBlockedReason?: string | null; onEdit?: () => void; onDelete?: () => void; onCycleChange?: (id: string, running: boolean) => void; onWeekCompletionChange: (id: string, completed: boolean) => void; onViewInstances: () => void }) {
  const tools = useContext(TaskToolsContext);
  const recurrenceLabel = task.type === 'RECURRING'
    ? task.frequency === 'WEEKLY'
      ? task.interval === 1 ? '每周' : `每 ${task.interval} 周`
      : task.interval === 1 ? '每天' : `每 ${task.interval} 天`
    : null;
  const timeStatus: TimeStatus = task.type === 'RECURRING'
    ? task.definitionStatus === 'CANCELLED' ? 'CYCLE_CANCELLED' : task.definitionStatus
    : task.pendingCount ? 'ACTIVE' : task.completedCount ? 'COMPLETED' : task.cancelledCount ? 'CANCELLED' : 'ACTIVE';
  return (
    <div {...jumpTarget(Boolean(highlighted))} className="flex items-center gap-1 py-3 hover:bg-muted/40 data-jump-highlight:px-3 sm:gap-3 sm:pl-1.5">
      <span className={`hidden size-5 shrink-0 place-items-center sm:grid ${task.type === 'RECURRING' ? 'text-primary' : 'text-muted-foreground'}`}>
        {task.type === 'RECURRING' ? <Repeat2 className="size-3.5" /> : <CircleDashed className="size-3.5" />}
      </span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium [overflow-wrap:anywhere]"><TaskTitle id={task.id} title={task.title} completed={isTaskCompleted(task)} /></span><span className="mt-0.5 block text-xs text-muted-foreground">{task.plannedDate && task.pendingCount > 0 ? shortDate(task.plannedDate) + " 执行 · " : ""}{recurrenceLabel ?? (task.ownDueDate ? `${shortDate(task.ownDueDate)} 截止` : '未安排截止日期')} · {task.type === 'ONE_TIME' && endDate && timeStatus === 'ACTIVE' ? deadlineLabel(endDate, today) : timeStatusLabel(task.startDate, endDate, today, 'WEEK', timeStatus)}{task.currentWeekCompleted ? ' · 本周已完成' : ''}{task.currentWeekCompleted && weekUndoBlockedReason ? ` · ${weekUndoBlockedReason}` : ''}{task.autoDeletedOverdueCount ? ` · 已自动清理 ${task.autoDeletedOverdueCount} 条旧逾期` : ''}</span></span>
      <span className="hidden text-xs text-muted-foreground sm:inline">{task.pendingCount ? `${task.pendingCount} 待处理` : task.type === 'RECURRING' && task.definitionStatus === 'ACTIVE' ? '循环中' : task.completedCount ? '已完成' : '已取消'}</span>
      {isUnscheduled(task) && task.startDate <= today && onEdit && (
        <Button variant="ghost" size="sm" className="shrink-0 text-primary" onClick={() => void tools?.plan(task.id, today).catch(() => {})}>加入今天</Button>
      )}
      <Button variant="ghost" size="sm" className="shrink-0 text-primary" onClick={onViewInstances}>{task.pendingCount ? '处理' : '记录'}</Button>
      <ManageMenu label={task.title} onEdit={onEdit} onDelete={onDelete} actions={[
        ...(task.frequency === 'WEEKLY' && task.currentWeekCompleted && !weekUndoBlockedReason ? [{ label: '撤销本周完成', icon: RotateCcw, onClick: () => onWeekCompletionChange(task.id, false) }] : []),
        ...(task.type === 'RECURRING' && onCycleChange ? [{ label: task.definitionStatus !== 'ACTIVE' ? '恢复循环' : '停止循环', icon: task.definitionStatus !== 'ACTIVE' ? PlayCircle : PauseCircle, onClick: () => onCycleChange(task.id, task.definitionStatus !== 'ACTIVE') }] : []),
      ]} />
    </div>
  );
}

function ManageMenu({ label, onEdit, onDelete, actions = [] }: { label: string; onEdit?: () => void; onDelete?: () => void; actions?: Array<{ label: string; icon: typeof Check; onClick: () => void }> }) {
  if (!onEdit && !onDelete && !actions.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${label}更多操作`}
        title={`${label}更多操作`}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        {onEdit ? <DropdownMenuItem onClick={onEdit}><Pencil />编辑</DropdownMenuItem> : null}
        {actions.map((action) => {
          const Icon = action.icon;
          return <DropdownMenuItem key={action.label} onClick={action.onClick}><Icon />{action.label}</DropdownMenuItem>;
        })}
        {onDelete ? <DropdownMenuItem variant="destructive" onClick={onDelete}><Trash2 />删除</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
