'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, dateInTimeZone, parseDate, weekStart } from '@/lib/date';
import type { PlannerData, PlannerOccurrence } from '@/lib/planner-types';
import { nextDate } from '@/lib/schedule';
import { WeeklyProgress } from './weekly-targets';
import { TaskRow } from '@/components/planner/task-row';
import { revealTarget } from './jump-target';

export type AgendaFocus = { date: string; occurrenceId?: string };

const weekdays = ['日', '一', '二', '三', '四', '五', '六'];

function weekday(date: string) {
  return weekdays[parseDate(date).getUTCDay()];
}

function dateLabel(date: string) {
  const parsed = parseDate(date);
  return `${parsed.getUTCMonth() + 1} 月 ${parsed.getUTCDate()} 日`;
}

export function TodayHeading({ today, completed, pending, actual, skipped }: {
  today: string;
  completed: number;
  pending: number;
  actual: number;
  skipped: number;
}) {
  const total = completed + pending + skipped;
  const progress = total ? completed / total * 100 : 0;
  return (
    <div className="mb-[18px] flex min-h-[54px] items-center justify-between gap-2 sm:mb-[27px] sm:min-h-16">
      <div className="flex flex-wrap items-baseline gap-x-3 sm:gap-x-5">
        <h1 className="text-[29px] font-bold sm:text-4xl">今日</h1>
        <time className="text-[13px] text-muted-foreground sm:text-[15px]" dateTime={today}>
          {dateLabel(today)}&ensp;星期{weekday(today)}
        </time>
      </div>
      <div className="flex items-center gap-3 text-[13px] text-muted-foreground">
        <span className="hidden text-right sm:block">今日计划<span className="block text-xs">实际完成 {actual} 项</span></span>
        <output
          className="day-dial relative grid size-[51px] place-items-center sm:size-[58px]"
          style={{ '--progress': `${progress}%` } as CSSProperties}
          key={completed}
          aria-label={`今日计划完成 ${completed} 项，共 ${total} 项，实际完成 ${actual} 项`}
        >
          <span className="text-xs font-medium"><b className="text-[15px] text-foreground">{completed}</b> / {total}</span>
        </output>
      </div>
    </div>
  );
}

type ScheduleProps = {
  today: string;
  days: number;
  occurrences: PlannerOccurrence[];
};

function WeekCalendar({ today, days, occurrences, selected, onSelect }: ScheduleProps & {
  selected?: string;
  onSelect: (date: string) => void;
}) {
  const firstWeek = weekStart(today);
  const lastWeek = weekStart(addDays(today, days));
  const [week, setWeek] = useState(weekStart(selected ?? today));
  const start = week < firstWeek ? firstWeek : week > lastWeek ? lastWeek : week;
  const end = addDays(start, 6);
  const dates = Array.from({ length: 7 }, (_, offset) => addDays(start, offset));
  const month = (date: string) => `${parseDate(date).getUTCMonth() + 1} 月`;
  const year = (date: string) => date.slice(0, 4);
  const crossesMonth = start.slice(0, 7) !== end.slice(0, 7);
  const arrow = 'grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground enabled:hover:bg-accent disabled:opacity-35';
  return (
    <section className="rounded-[18px] bg-[#f5f8ff] dark:bg-muted px-4 pb-5 pt-4 sm:px-[18px] sm:pb-6" aria-label="近期周历">
      <div className="flex items-center gap-1">
        <h2 className="mr-auto pl-1 text-sm font-semibold">
          {year(start)} 年 {month(start)}
          {crossesMonth && ` – ${year(start) !== year(end) ? year(end) + ' 年 ' : ''}${month(end)}`}
        </h2>
        <button className={arrow} disabled={start === firstWeek} aria-label="上一周" onClick={() => setWeek(addDays(start, -7))}><ChevronLeft className="size-4" /></button>
        <button className={arrow} disabled={start === lastWeek} aria-label="下一周" onClick={() => setWeek(addDays(start, 7))}><ChevronRight className="size-4" /></button>
      </div>
      <div className="mt-4 grid grid-cols-7 text-center text-xs text-muted-foreground">
        {dates.map((date) => {
          const count = occurrences.filter((item) => nextDate(item, today) === date).length;
          const current = date === today;
          const active = date === (selected ?? today);
          return (
            <button
              key={date}
              className="group relative flex flex-col items-center gap-2"
              aria-label={`${dateLabel(date)}${current ? '，今天' : ''}，${count} 项近期任务`}
              aria-current={current ? 'date' : undefined}
              disabled={!count}
              onClick={() => onSelect(date)}
            >
              <span className={current ? 'font-semibold text-primary' : ''}>{weekday(date)}</span>
              <span className={`grid size-[30px] place-items-center rounded-full text-sm font-medium ${active ? 'bg-primary text-primary-foreground' : 'text-foreground group-enabled:group-hover:bg-accent'}`}>
                {parseDate(date).getUTCDate()}
              </span>
              {count > 0 && <span className="absolute -bottom-1.5 size-1 rounded-full bg-primary/75" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function TodayRail({ data, days, upcoming, onOpenUpcoming, onTargets }: {
  data: PlannerData;
  days: number;
  upcoming: PlannerOccurrence[];
  onOpenUpcoming: (date?: string, occurrenceId?: string) => void;
  onTargets: (id?: string) => void;
}) {
  const completedByDay = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(data.today, index - 6);
    const count = data.occurrences.filter((item) =>
      item.status === 'COMPLETED' && item.completedAt && dateInTimeZone(item.completedAt, data.timeZone) === date,
    ).length;
    return { date, count };
  });
  const total = completedByDay.reduce((sum, day) => sum + day.count, 0);
  const maxCount = Math.max(3, ...completedByDay.map((day) => day.count));
  return (
    <aside className="hidden pt-3 min-[1120px]:block">
      <div className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto pb-3">
        <WeekCalendar today={data.today} days={days} occurrences={upcoming} onSelect={onOpenUpcoming} />
        <section className="mx-1 mt-9">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">接下来</h2>
            <button onClick={() => onOpenUpcoming()} className="flex items-center gap-1 py-1 text-xs text-muted-foreground hover:text-primary">
              查看全部 <ArrowUpRight className="size-3.5" />
            </button>
          </div>
          {upcoming.length === 0 && <p className="pb-4 text-sm text-muted-foreground">未来 {days} 天暂无安排</p>}
          {upcoming.slice(0, 3).map((item) => {
            const date = nextDate(item, data.today) ?? item.scheduledDate;
            return (
              <button key={item.id} onClick={() => onOpenUpcoming(date, item.id)}
                className="relative flex w-full items-center gap-4 pb-4 text-left hover:text-primary not-last:before:absolute not-last:before:left-[51px] not-last:before:top-[22px] not-last:before:-bottom-[22px] not-last:before:w-px not-last:before:bg-border">
                <time dateTime={date} className="w-8 shrink-0 text-center text-xs leading-5 text-muted-foreground">
                  <b className="block text-[19px] font-medium leading-6 text-foreground">{parseDate(date).getUTCDate()}</b>
                  {date === addDays(data.today, 1) ? '明天' : `周${weekday(date)}`}
                </time>
                <span className="z-10 size-[7px] shrink-0 rounded-full bg-primary/75 ring-4 ring-background" />
                <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{item.title}</span>
              </button>
            );
          })}
        </section>
        <WeeklyProgress data={data} onOpen={onTargets} />
        <section className="mx-1 mt-6 border-t pt-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">近 7 天</h2>
            <span className="text-xs text-muted-foreground">完成 {total} 项</span>
          </div>
          <div className="mt-4 flex items-end justify-between gap-3 text-center text-[11px] text-muted-foreground">
            {completedByDay.map(({ date, count }) => (
              <div key={date} className="flex flex-1 flex-col items-center gap-2" title={`${dateLabel(date)}完成 ${count} 项`}>
                <span className={`w-full max-w-[22px] rounded-t rounded-b-sm ${date === data.today ? 'bg-primary' : 'bg-primary/15'}`}
                  style={{ height: Math.max(3, 54 * count / maxCount) }} />
                {date === data.today ? '今' : weekday(date)}
              </div>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
}

export function UpcomingView({ today, days, occurrences, initialFocus, onRangeChange, onEditTask, onDeleteTask, onStatusChange, onGoToPlan }: ScheduleProps & {
  initialFocus: AgendaFocus | null;
  onRangeChange: (days: number) => void;
  onEditTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onStatusChange: React.ComponentProps<typeof TaskRow>['onStatusChange'];
  onGoToPlan: (sectionId: string, sourceId?: string) => void;
}) {
  const [selected, setSelected] = useState(initialFocus);
  const grouped = new Map<string, PlannerOccurrence[]>();
  for (const item of occurrences) {
    const date = nextDate(item, today);
    if (!date) continue;
    const group = grouped.get(date) ?? [];
    group.push(item);
    grouped.set(date, group);
  }
  const activeDay = selected && grouped.has(selected.date) ? selected.date : undefined;
  useEffect(() => {
    if (!selected) return;
    const target = document.querySelector<HTMLElement>('[data-agenda-highlight]');
    if (target) revealTarget(target);
  }, [selected]);

  return (
    <div className="grid items-start gap-7 min-[1120px]:grid-cols-[minmax(0,1fr)_278px] min-[1120px]:gap-14">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:min-h-16">
        <h1 className="text-[28px] font-bold sm:text-4xl">近期任务</h1>
        <fieldset aria-label="查看范围" className="flex rounded-lg bg-muted p-1 text-xs">
          {[7, 14, 30].map((range) => (
            <button key={range} aria-pressed={range === days}
              onClick={() => { setSelected(null); onRangeChange(range); }}
              className="rounded-md px-2.5 py-2 text-muted-foreground aria-pressed:bg-background aria-pressed:font-semibold aria-pressed:text-primary aria-pressed:shadow-sm sm:px-4">
              {range} 天
            </button>
          ))}
        </fieldset>
      </div>
      <div className="min-[1120px]:sticky min-[1120px]:top-10 min-[1120px]:col-start-2 min-[1120px]:row-span-2 min-[1120px]:mt-3">
        <WeekCalendar key={days} today={today} days={days} occurrences={occurrences} selected={activeDay}
          onSelect={(date) => setSelected({ date })} />
      </div>
      <section aria-label={`未来 ${days} 天执行或到期的普通任务`}>
        {grouped.size === 0 &&
          <div className="flex flex-col items-center gap-3 py-14 text-sm text-muted-foreground">
            <CalendarDays className="size-7 text-primary" />未来 {days} 天暂无执行或到期的普通任务
          </div>}
        {Array.from(grouped, ([date, tasks]) => (
          <div key={date} className="relative ml-1 border-l pl-5 pb-6 last:border-transparent sm:pl-7">
            <span className="absolute top-3 -left-[5px] size-[9px] rounded-full bg-primary ring-4 ring-background" />
            <h2 id={'agenda-' + date} tabIndex={-1} data-agenda-day="" data-agenda-highlight={date === activeDay && !selected?.occurrenceId ? '' : undefined}
              className="-ml-2 flex items-center gap-3 px-2 py-1.5 text-[15px] font-semibold">
              {dateLabel(date)} 星期{weekday(date)}
              <span className="text-xs font-normal text-muted-foreground">{tasks.length} 项</span>
            </h2>
            <div className="divide-y">
              {tasks.map((occurrence) => (
                <TaskRow key={occurrence.id} occurrence={occurrence} today={today}
                  agendaHighlight={selected?.occurrenceId === occurrence.id}
                  onEditTask={onEditTask} onDeleteTask={onDeleteTask} onStatusChange={onStatusChange} onGoToPlan={(sectionId) => onGoToPlan(sectionId, occurrence.id)} />
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
