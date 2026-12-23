'use client';

import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { INBOX_AREA_ID, INBOX_GOAL_ID } from '@/lib/planner-inbox';
import type { PlannerData } from '@/lib/planner-types';
import { isTaskCompleted } from '@/lib/schedule';
import { cn } from '@/lib/utils';
import { planSectionId, taskPath } from './plan-links';

export function PlannerSearch({ data, onClose, onPlan, onTask }: {
  data: PlannerData;
  onClose: () => void;
  onPlan: (id: string) => void;
  onTask: (id: string) => void;
}) {
  const structure = [
    ...data.areas.filter((area) => area.id !== INBOX_AREA_ID).map((area) => ({ id: planSectionId('area', area.id), label: '领域', title: area.name })),
    ...data.goals.filter((goal) => goal.id !== INBOX_GOAL_ID).map((goal) => ({ id: planSectionId('goal', goal.id), label: '目标', title: goal.title })),
    ...data.projects.map((project) => ({ id: planSectionId('project', project.id), label: '项目', title: project.title })),
  ];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="gap-2 p-3 sm:max-w-xl">
        <DialogHeader className="sr-only"><DialogTitle>搜索事项</DialogTitle></DialogHeader>
        <Command className="h-auto" label="搜索事项">
          <div className="pr-8"><CommandInput placeholder="搜索任务、备注、项目、目标或领域" /></div>
          <CommandList className="max-h-[55dvh]">
            <CommandEmpty>没有匹配的事项</CommandEmpty>
            <CommandGroup heading="任务">
              {data.taskDefinitions.map((task) => {
                const path = taskPath(data, task);
                const parent = task.goalId === INBOX_GOAL_ID ? '收集箱' : path.projectTitle || path.goalTitle;
                return (
                  <CommandItem key={task.id} value={task.id} keywords={[task.title, task.description, parent ?? '']}
                    onSelect={() => { onClose(); onTask(task.id); }}>
                    <span className="min-w-0">
                      <span className={cn('block truncate', isTaskCompleted(task) && 'text-muted-foreground line-through decoration-[1.5px]')}>{task.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{parent}</span>
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandGroup heading="领域、目标和项目">
              {structure.map((item) => (
                <CommandItem key={item.id} value={item.id} keywords={[item.title, item.label]} onSelect={() => { onClose(); onPlan(item.id); }}>
                  <span className="shrink-0 text-xs text-muted-foreground">{item.label}</span>
                  <span className="truncate">{item.title}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
