'use client';

import { useState, type SyntheticEvent } from 'react';
import { Plus, Settings2 } from 'lucide-react';
import { dateInTimeZone, weekStart } from '@/lib/date';
import { isTaskCompleted } from '@/lib/schedule';
import type { PlannerData, WeeklyTarget } from '@/lib/planner-types';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TaskTitle } from './task-tools';
import { jumpTarget } from './jump-target';

function weekProgress(data: PlannerData) {
  const start = weekStart(data.today);
  const completed = new Set(data.occurrences.filter((item) => item.status === 'COMPLETED' && item.completedAt
    && weekStart(dateInTimeZone(item.completedAt, data.timeZone)) === start).map((item) => item.taskId));
  return data.weeklyTargets.map((target) => {
    const tasks = data.taskDefinitions.filter((task) => task.weeklyTargetId === target.id);
    const count = tasks.filter((task) => completed.has(task.id)).length;
    return { ...target, count, tasks: tasks.filter((task) => task.pendingCount || completed.has(task.id)) };
  });
}

export function WeeklyProgress({ data, onOpen }: { data: PlannerData; onOpen: (id?: string) => void }) {
  const targets = weekProgress(data);
  return (
    <section className="mx-1 mt-7 border-t pt-5">
      <button onClick={() => onOpen()} className="flex w-full items-center justify-between font-semibold hover:text-primary">
        本周目标<Settings2 className="size-4 text-muted-foreground" />
      </button>
      {!targets.length && <button className="mt-3 text-sm text-primary" onClick={() => onOpen()}>设置每周数量目标</button>}
      {targets.map((target) => (
        <button key={target.id} aria-label={target.title} onClick={() => onOpen(target.id)} className="mt-4 block w-full text-left text-sm hover:text-primary">
          <span className="flex justify-between gap-2"><span className="truncate">{target.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{target.count} / {target.quantity}</span>
          </span>
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: Math.min(100, 100 * target.count / target.quantity) + '%' }} />
          </span>
        </button>
      ))}
    </section>
  );
}

export function WeeklyTargetDialog({ data, initialTargetId, onClose, onSaved }: {
  data: PlannerData;
  initialTargetId?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [selected, setSelected] = useState(initialTargetId);
  const [draft, setDraft] = useState<WeeklyTarget | null>(null);
  const activeId = data.weeklyTargets.find((target) => target.id === selected)?.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(remove: boolean) {
    if (!draft || busy) return;
    if (remove && !window.confirm('移除这个每周目标？关联的任务会保留。')) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/weekly-targets' + (remove ? '?id=' + encodeURIComponent(draft.id) : ''), {
        method: remove ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: remove ? undefined : JSON.stringify(draft),
      });
      const result = await response.json() as { id?: string; error?: string };
      if (!response.ok) throw new Error(result.error || '保存失败');
      await onSaved();
      setSelected(remove ? undefined : result.id);
      setDraft(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }
  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(false);
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className={draft ? 'planner-editor' : 'planner-editor weekly-list'} initialFocus={false}>
        <DialogHeader>
          <DialogTitle {...jumpTarget(!draft && !activeId)} className="w-fit rounded-lg py-1.5 data-jump-highlight:px-3">本周目标</DialogTitle>
          <DialogDescription>每周一重新计数。新建或编辑普通任务时选择每周目标，按本周实际完成的任务数统计。</DialogDescription>
        </DialogHeader>
        {draft ? (
          <form className="space-y-4" onSubmit={submit}>
            <label htmlFor="target-name" className="block space-y-2">目标名称
              <Input id="target-name" required maxLength={40} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </label>
            <label htmlFor="target-count" className="block space-y-2">每周数量
              <Input id="target-count" type="number" min={1} max={999} required value={draft.quantity || ''} onChange={(event) => setDraft({ ...draft, quantity: Number(event.target.value) })} />
            </label>
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <div className="flex gap-2">
              {draft.id && <Button type="button" variant="ghost" disabled={busy} onClick={() => void save(true)} className="text-destructive">移除</Button>}
              <Button type="button" variant="ghost" disabled={busy} className="ml-auto" onClick={() => { setDraft(null); setError(''); }}>取消</Button>
              <Button type="submit" disabled={busy}>保存</Button>
            </div>
          </form>
        ) : (
          <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain">
            {weekProgress(data).map(({ id, title, quantity, count, tasks }) => (
              <section key={id} {...jumpTarget(activeId === id)} aria-labelledby={'weekly-' + id}
                className="space-y-2 rounded-xl px-3 py-3">
                <div className="flex items-center gap-3">
                  <h3 id={'weekly-' + id} className="flex-1 font-semibold [overflow-wrap:anywhere]">{title}</h3>
                  <span className="text-primary">{count} / {quantity}</span>
                  <Button variant="ghost" size="sm" onClick={() => { setSelected(id); setDraft({ id, title, quantity }); }}>编辑</Button>
                </div>
                {tasks.map((task) => (
                  <div key={task.id} className="flex gap-2 py-1">
                    <span className="shrink-0 text-xs leading-5 text-muted-foreground">{task.pendingCount ? '待办' : '完成'}</span>
                    <TaskTitle id={task.id} title={task.title} completed={isTaskCompleted(task)} />
                  </div>
                ))}
              </section>
            ))}
            <Button className="w-full" variant="outline" onClick={() => setDraft({ id: '', title: '', quantity: 1 })}><Plus />新增每周目标</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
