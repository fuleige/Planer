'use client';

import { createContext, useContext, useState } from 'react';
import { CalendarPlus, Loader2 } from 'lucide-react';
import { minDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { TaskDefinitionSummary } from '@/lib/planner-types';

type TaskTools = {
  open: (taskId: string, occurrenceId?: string) => void;
  plan: (taskId: string, plannedDate: string | null) => Promise<void>;
};

export const TaskToolsContext = createContext<TaskTools | null>(null);

export function TaskTitle({ id, occurrenceId, title, completed }: { id: string; occurrenceId?: string; title: string; completed: boolean }) {
  const tools = useContext(TaskToolsContext);
  return (
    <button
      type="button"
      onClick={() => tools?.open(id, occurrenceId)}
      className={cn(
        'text-left [overflow-wrap:anywhere] hover:text-primary focus-visible:text-primary',
        completed ? 'text-muted-foreground line-through decoration-[1.5px]' : 'hover:underline',
      )}
    >
      {title}
    </button>
  );
}

export function PlanDatePicker({ task, today, latest }: {
  task: TaskDefinitionSummary;
  today: string;
  latest: string | null;
}) {
  const tools = useContext(TaskToolsContext);
  const first = task.startDate > today ? task.startDate : today;
  const last = minDate(latest, task.ownDueDate);
  const [date, setDate] = useState(task.plannedDate ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (next: string | null) => {
    if (!tools || busy) return;
    setBusy(true);
    setError('');
    try {
      await tools.plan(task.id, next);
      setDate(next ?? '');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };
  if (last && last < today) return null;
  return (
    <div className="space-y-2 rounded-xl bg-muted/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <label className="font-medium" htmlFor="details-plan-date">计划执行日期</label>
        {first === today && task.ownDueDate !== today && task.plannedDate !== today && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save(today)} className="text-primary">
            <CalendarPlus />加入今天
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" id="details-plan-date" className="min-w-36 flex-1 bg-background" min={first} max={last ?? undefined}
          value={date} onChange={(event) => setDate(event.target.value)} />
        <Button size="sm" disabled={busy || !date || date < first || Boolean(last && date > last) || date === task.plannedDate} onClick={() => void save(date)}>
          {busy && <Loader2 className="animate-spin" />}保存
        </Button>
        {task.plannedDate && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save(null)}>清除</Button>}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
