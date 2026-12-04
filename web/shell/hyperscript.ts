export type Child = Node | string | number | null | undefined | false | Child[];

export function element(tag: string, attrs: Record<string, unknown> | null, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (value == null || value === false) continue;
    if (name === 'class') el.className = String(value);
    else if (name.startsWith('on')) el.addEventListener(name.slice(2), value as EventListener);
    else el.setAttribute(name, value === true ? '' : String(value));
  }
  const flat = (kids: Child[]): (Node | string)[] => kids.flatMap((kid) => (Array.isArray(kid) ? flat(kid) : kid == null || kid === false ? [] : [kid instanceof Node ? kid : String(kid)]));
  el.append(...flat(children));
  return el;
}
