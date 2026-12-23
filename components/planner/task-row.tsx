'use client';

import { Ban, CalendarClock, ClockAlert, MoreHorizontal, PauseCircle, Pencil, PlayCircle, Repeat2, RotateCcw, Trash2 } from 'lucide-react';
import { TaskTitle, TaskToolsContext } from './task-tools';
import { useContext } from 'react';
import { deadlineLabel, relativeDay } from '@/lib/schedule';
import { Checkbox } from '@/components/ui/checkbox';
import { CompactAction } from '@/components/planner/compact-action';
import { parentPlanSection, TaskPath } from '@/components/planner/plan-links';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { PlannerOccurrence, TaskStatus } from '@/lib/planner-types';
import { minDate } from '@/lib/date';
import { timeStatusLabel } from '@/lib/duration';

type Props = {
  occurrence: PlannerOccurrence;
  today: string;
  onStatusChange: (id: string, status: TaskStatus) => void;
  onEditTask?: (id: string) => void;
  onDeleteTask?: (id: string) => void;
  onCycleChange?: (id: string, running: boolean) => void;
  onClearOverdue?: (id: string) => void;
  onRescheduleOverdue?: (id: string) => void;
  onWeekComplete?: (id: string) => void;
  todayMode?: 'PENDING' | 'HANDLED';
  agendaHighlight?: boolean;
  returnHighlight?: boolean;
  undoBlockedReason?: string | null;
  onGoToPlan: (sectionId: string) => void;
};

function shortDate(date: string) {
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(
    new Date(`${date}T00:00:00`),
  );
}

function taskMeta(occurrence: PlannerOccurrence, today: string) {
  if (occurrence.type === 'RECURRING') {
    const rule = occurrence.frequency === 'WEEKLY'
      ? occurrence.interval === 1 ? '每周循环' : `每 ${occurrence.interval} 周`
      : occurrence.interval === 1 ? '每日循环' : `每 ${occurrence.interval} 天`;
    return occurrence.definitionStatus === 'CANCELLED' ? `${rule} · 已取消循环` : occurrence.definitionStatus === 'STOPPED' ? `${rule} · 已停止` : rule;
  }
  if (!occurrence.dueDate) return '未安排截止日期';
  if (occurrence.dueDate === today) return '今天截止';
  if (occurrence.dueDate < today) return `已逾期 · ${shortDate(occurrence.dueDate)}`;
  return `${shortDate(occurrence.dueDate)} 截止`;
}

export function TaskRow({ occurrence, today, onStatusChange, onEditTask, onDeleteTask, onCycleChange, onClearOverdue, onRescheduleOverdue, onWeekComplete, todayMode, agendaHighlight, returnHighlight, undoBlockedReason, onGoToPlan }: Props) {
  const tools = useContext(TaskToolsContext);
  const completed = occurrence.status === 'COMPLETED';
  const cancelled = occurrence.status === 'CANCELLED';
  const overdue = occurrence.status === 'PENDING' && Boolean(occurrence.dueDate && occurrence.dueDate < today);
  const handled = todayMode === 'HANDLED';
  const scheduleLabel = taskMeta(occurrence, today);
  const end = occurrence.type === 'RECURRING'
    ? minDate(occurrence.recurrenceEndDate, occurrence.areaDueDate, occurrence.goalDueDate, occurrence.projectDueDate)
    : occurrence.taskOwnDueDate;
  const timeLabel = occurrence.type === 'ONE_TIME' && end ? deadlineLabel(end, today) : timeStatusLabel(occurrence.taskStartDate, end, today, 'WEEK');
  const planned = occurrence.plannedDate;
  const showSchedule = overdue || (occurrence.type === 'RECURRING'
    && (occurrence.frequency === 'WEEKLY' || occurrence.interval !== 1 || occurrence.definitionStatus !== 'ACTIVE'));
  const showTime = !handled && !overdue && end && timeLabel !== scheduleLabel;
  return (
    <article data-agenda-highlight={agendaHighlight ? '' : undefined} data-jump-highlight={returnHighlight ? '' : undefined}
      tabIndex={agendaHighlight || returnHighlight ? -1 : undefined} className="py-[15px] sm:py-[19px]">
      <div className="flex items-start gap-3 sm:gap-[15px]">
        {overdue ? (
          <ClockAlert className="mt-0.5 size-5 shrink-0 text-[#b44730] dark:text-[#ffb59f]" aria-label="逾期" />
        ) : cancelled ? (
          <Ban className="mt-0.5 size-5 shrink-0 text-amber-600" aria-label="已跳过或取消" />
        ) : (
          <Checkbox
            checked={completed}
            disabled={handled}
            onCheckedChange={() => onStatusChange(occurrence.id, completed ? 'PENDING' : 'COMPLETED')}
            aria-label={`${handled ? '已完成' : todayMode === 'PENDING' ? '今日完成' : '完成'}${occurrence.title}`}
            className={`${completed ? 'completion-mark' : ''} mt-0.5 size-5 rounded-[6px] border-[1.5px] border-[#b2bfd4] dark:border-slate-300 hover:border-primary disabled:opacity-100 data-checked:border-transparent data-checked:bg-accent data-checked:text-primary dark:data-checked:text-primary-foreground sm:size-[21px] sm:rounded-[7px]`}
          />
        )}
        <div className="min-w-0 flex-1">
          <h3 className={`text-[15.5px] leading-6 font-medium [overflow-wrap:anywhere] sm:text-base ${handled ? 'text-muted-foreground' : 'text-foreground'}`}>
            <TaskTitle id={occurrence.taskId} occurrenceId={occurrence.id} title={occurrence.title} completed={completed} />
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs leading-5 text-muted-foreground sm:mt-1.5 sm:text-[12.5px]">
            <TaskPath source={occurrence} onNavigate={onGoToPlan} />
            {showSchedule && <span className={overdue ? 'text-[#b44730] dark:text-[#ffb59f]' : ''}>{scheduleLabel}</span>}
            {!handled && !overdue && planned && planned !== end && (
              <span className="text-primary">{planned < today ? '此前安排' : relativeDay(planned, today) + '执行'}</span>
            )}
            {showTime && <span>{timeLabel}</span>}
          </div>
          {overdue && occurrence.type === 'ONE_TIME' && onRescheduleOverdue && (
            <CompactAction className="-ml-1.5" icon={CalendarClock} onClick={() => onRescheduleOverdue(occurrence.id)}>重设截止日期</CompactAction>
          )}
          {handled && undoBlockedReason && (
            <p className="mt-2 text-xs text-amber-800">
              {undoBlockedReason}
              {(undoBlockedReason.includes('目标') || undoBlockedReason.includes('项目')) && (
                <button className="ml-1 underline" onClick={() => onGoToPlan(parentPlanSection(occurrence.goalId, occurrence.projectId, undoBlockedReason))}>前往总事项</button>
              )}
            </p>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger className="-mt-2 -mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`${occurrence.title}更多操作`}>
            <MoreHorizontal className="size-[19px]" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40 max-sm:[&_[role=menuitem]]:min-h-10">
            {overdue ? (
              onClearOverdue && <DropdownMenuItem variant="destructive" onClick={() => onClearOverdue(occurrence.id)}>
                <Trash2 />{occurrence.type === 'RECURRING' ? '删除本条逾期' : '删除任务'}
              </DropdownMenuItem>
            ) : (
              <>
                {handled && <DropdownMenuItem disabled={Boolean(undoBlockedReason)} onClick={() => onStatusChange(occurrence.id, 'PENDING')}>
                  <RotateCcw />撤回今日操作
                </DropdownMenuItem>}
                {!handled && occurrence.type === 'ONE_TIME' && occurrence.taskStartDate <= today && planned !== today && occurrence.dueDate !== today && (
                  <DropdownMenuItem onClick={() => void tools?.plan(occurrence.taskId, today).catch(() => {})}><CalendarClock />加入今天</DropdownMenuItem>
                )}
                {onEditTask && <DropdownMenuItem onClick={() => onEditTask(occurrence.taskId)}><Pencil />编辑任务</DropdownMenuItem>}
                {onWeekComplete && <DropdownMenuItem onClick={() => onWeekComplete(occurrence.taskId)}><Repeat2 />本周完成</DropdownMenuItem>}
                {!handled && <DropdownMenuItem onClick={() => onStatusChange(occurrence.id, 'CANCELLED')}>
                  <Ban />{occurrence.type === 'RECURRING' ? '今日跳过' : '取消任务'}
                </DropdownMenuItem>}
                {onCycleChange && occurrence.type === 'RECURRING' && (
                  <DropdownMenuItem onClick={() => onCycleChange(occurrence.taskId, occurrence.definitionStatus !== 'ACTIVE')}>
                    {occurrence.definitionStatus !== 'ACTIVE' ? <PlayCircle /> : <PauseCircle />}
                    {occurrence.definitionStatus !== 'ACTIVE' ? '恢复循环' : '停止循环'}
                  </DropdownMenuItem>
                )}
                {onDeleteTask && <DropdownMenuItem variant="destructive" onClick={() => onDeleteTask(occurrence.taskId)}><Trash2 />删除任务</DropdownMenuItem>}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </article>
  );
}
