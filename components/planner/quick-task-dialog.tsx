'use client';

import { useRef, useState, type SyntheticEvent } from 'react';
import { CornerDownLeft, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function useQuickTask(onSaved: () => Promise<void>) {
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    setError('');
    setSavedId(null);
    try {
      const response = await fetch('/api/tasks/quick', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: title.trim() }),
      });
      const result = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error || '无法保存任务');
      setTitle('');
      setSavedId(result.id);
      await onSaved();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '无法保存任务');
    } finally {
      setSubmitting(false);
      input.current?.focus();
    }
  };

  return { input, title, setTitle, submitting, savedId, error, submit };
}

export function QuickTaskInput({ onSaved }: { onSaved: () => Promise<void> }) {
  const { input, title, setTitle, submitting, error, submit } = useQuickTask(onSaved);
  return (
    <form onSubmit={submit} className="mb-[18px] max-sm:mb-3">
      <div className="flex h-[46px] items-center gap-2 rounded-[11px] border border-input pl-3 pr-1 shadow-[0_2px_5px_#15357207] focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10 sm:h-[50px] sm:gap-3 sm:pl-4">
        <Plus className="size-[19px] text-primary" aria-hidden="true" />
        <input
          ref={input}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-full min-w-0 flex-1 text-base outline-none placeholder:text-sm placeholder:text-muted-foreground sm:text-sm"
          aria-label="快速记录到收集箱"
          placeholder="快速记录到收集箱…"
          enterKeyHint="done"
          maxLength={120}
          readOnly={submitting}
          required
        />
        <button type="submit" disabled={!title.trim() || submitting} aria-label="保存到收集箱"
          className="grid size-10 place-items-center rounded-lg text-primary hover:bg-accent disabled:text-muted-foreground disabled:hover:bg-transparent">
          {submitting ? <Loader2 className="size-4 animate-spin" /> : <CornerDownLeft className="size-4 sm:h-5 sm:w-7 sm:rounded sm:border sm:p-0.5" />}
        </button>
      </div>
      {error ? <p className="mt-2 text-sm text-destructive" role="alert">{error}</p> : null}
    </form>
  );
}

export function QuickTaskDialog({ onClose, onSaved, onViewInbox }: {
  onClose: () => void;
  onSaved: () => Promise<void>;
  onViewInbox: (id: string | null) => void;
}) {
  const { input, title, setTitle, submitting, savedId, error, submit } = useQuickTask(onSaved);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
      <DialogContent className="planner-editor" initialFocus={input}>
        <DialogHeader>
          <DialogTitle className="text-lg">快速新增任务</DialogTitle>
          <DialogDescription>任务会存入收集箱，可稍后补日期或归类。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="quick-task-title">任务名称</Label>
            <Input
              ref={input}
              id="quick-task-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="记下要做的事"
              maxLength={120}
              readOnly={submitting}
              enterKeyHint="done"
              required
            />
            {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
            <output className={savedId ? 'block text-sm text-muted-foreground' : 'sr-only'}>
              {savedId ? '已存入收集箱，可以继续记录。' : ''}
            </output>
          </div>
          <DialogFooter className="sm:justify-between">
            <Button type="button" variant="ghost" onClick={() => onViewInbox(savedId)} disabled={submitting}>查看收集箱</Button>
            <Button type="submit" disabled={submitting || !title.trim()}>
              {submitting ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
