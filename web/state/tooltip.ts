const GAP = 8;
const EDGE = 16;
const INTERACTIVE = 'button, a[href], input, select, label, [role="button"]';

export interface Tooltips {
  hide(): void;
  dispose(): void;
}

export function createTooltips(doc: Document = document): Tooltips {
  const view = doc.defaultView ?? window;
  const tip = doc.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  doc.body.append(tip);
  let target: HTMLElement | null = null;
  let lastPointer = 'mouse';

  function show(el: HTMLElement) {
    target = el;
    const layer = el.closest('dialog[open]') ?? doc.body;
    if (tip.parentElement !== layer) layer.append(tip);
    const note = el.dataset.tipNote ? [Object.assign(doc.createElement('span'), { className: 'tip-note', textContent: el.dataset.tipNote })] : [];
    tip.replaceChildren(el.dataset.tip ?? '', ...note);
    tip.hidden = false;
    const anchor = el.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const left = Math.min(Math.max(EDGE, anchor.left + anchor.width / 2 - box.width / 2), view.innerWidth - box.width - EDGE);
    const above = anchor.top - box.height - GAP >= GAP;
    tip.style.left = `${left}px`;
    tip.style.top = `${above ? anchor.top - box.height - GAP : anchor.bottom + GAP}px`;
    tip.style.setProperty('--arrow-x', `${anchor.left + anchor.width / 2 - left}px`);
    tip.classList.toggle('below', !above);
    view.requestAnimationFrame(() => tip.classList.add('show'));
  }

  function hide() {
    target = null;
    tip.classList.remove('show');
    tip.hidden = true;
  }

  const tipped = (event: Event) => (event.target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;
  const listeners: [EventTarget, string, (event: Event) => void, AddEventListenerOptions][] = [
    [doc, 'pointerdown', (event) => (lastPointer = (event as PointerEvent).pointerType), { capture: true }],
    [doc, 'keydown', () => (lastPointer = 'keyboard'), { capture: true }],
    [doc, 'mouseover', (event) => {
      if (lastPointer === 'touch') return;
      if (target && !target.isConnected) hide();
      const el = tipped(event);
      if (el === target) return;
      if (el) show(el);
      else hide();
    }, {}],
    [doc, 'focusin', (event) => {
      if (lastPointer === 'touch') return;
      const el = tipped(event);
      if (el) show(el);
      else hide();
    }, {}],
    [doc, 'focusout', hide, {}],
    [doc, 'click', (event) => {
      const el = lastPointer === 'touch' ? tipped(event) : null;
      if (el && el !== target && !el.closest(INTERACTIVE)) show(el);
      else hide();
    }, { capture: true }],
    [view, 'scroll', hide, { passive: true, capture: true }],
  ];
  listeners.forEach(([on, type, listener, options]) => on.addEventListener(type, listener, options));

  return {
    hide,
    dispose() {
      listeners.forEach(([on, type, listener, options]) => on.removeEventListener(type, listener, options));
      tip.remove();
    },
  };
}
