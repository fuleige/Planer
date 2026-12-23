'use client';

import { useEffect } from 'react';
import { Check, Clock3, Moon, Sun } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ThemeMode } from '@/lib/planner-types';
import { appearanceAt } from '@/lib/appearance';

export function useAppearance(mode?: ThemeMode) {
  useEffect(() => {
    const root = document.documentElement;
    const theme = mode ?? (root.dataset.appearance as ThemeMode | undefined) ?? 'auto';
    root.dataset.appearance = theme;
    let timer: number;
    function update() {
      window.clearTimeout(timer);
      const { dark, nextChangeMs } = appearanceAt(theme);
      root.classList.toggle('dark', dark);
      if (nextChangeMs !== null) timer = window.setTimeout(update, nextChangeMs + 50);
    }
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    window.addEventListener('focus', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pageshow', update);
      window.removeEventListener('focus', update);
    };
  }, [mode]);
}

const choices = [
  { mode: 'auto', label: '按时间自动', icon: Clock3 },
  { mode: 'light', label: '始终浅色', icon: Sun },
  { mode: 'dark', label: '始终深色', icon: Moon },
] as const;

export function AppearanceMenu({ mode, onChange, compact = false }: {
  mode: ThemeMode;
  onChange: (mode: ThemeMode) => void;
  compact?: boolean;
}) {
  const selected = choices.find((item) => item.mode === mode) ?? choices[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`外观，${selected.label}`}
        className={compact ? 'grid size-10 place-items-center text-muted-foreground' : 'planner-nav-item'}>
        <Sun className="size-[19px] dark:hidden" /><Moon className="hidden size-[19px] dark:block" />
        {!compact && <>外观<span className="ml-auto text-xs text-muted-foreground">{selected.label}</span></>}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" side={compact ? 'bottom' : 'top'} align={compact ? 'end' : 'start'}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>北京时间 · 19:00 – 07:00 夜间</DropdownMenuLabel>
          {choices.map((item) => (
            <DropdownMenuItem key={item.mode} onClick={() => onChange(item.mode)} className="min-h-10">
              <item.icon />{item.label}{mode === item.mode && <Check className="ml-auto text-primary" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
