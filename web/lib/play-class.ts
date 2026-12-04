const removals = new WeakMap<Element, Map<string, ReturnType<typeof setTimeout>>>();

export function playClass(el: Element | undefined, cls: string, ms = 600): void {
  if (!el) return;
  const pending = removals.get(el) ?? new Map<string, ReturnType<typeof setTimeout>>();
  removals.set(el, pending);
  clearTimeout(pending.get(cls));
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  pending.set(
    cls,
    setTimeout(() => {
      el.classList.remove(cls);
      pending.delete(cls);
    }, ms),
  );
}
