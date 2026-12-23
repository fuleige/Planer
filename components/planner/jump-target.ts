export function revealTarget(element: HTMLElement) {
  const inDialog = Boolean(element.closest('[role="dialog"]'));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'start', behavior: inDialog || reducedMotion ? 'instant' : 'smooth' });
}

// A callback ref also runs when a dialog portal mounts after its parent.
function onMount(element: HTMLElement | null) {
  if (!element) return;
  const frame = requestAnimationFrame(() => revealTarget(element));
  return () => cancelAnimationFrame(frame);
}

export function jumpTarget(selected: boolean) {
  return selected ? { ref: onMount, tabIndex: -1, 'data-jump-highlight': '' } : {};
}
