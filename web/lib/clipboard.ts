import { toast } from '../state/toast.ts';

function copyWithSelection(text: string, html: string | null): boolean {
  const area = document.createElement('textarea');
  area.readOnly = true;
  area.setAttribute('aria-hidden', 'true');
  Object.assign(area.style, { position: 'fixed', top: '0', left: '0', opacity: '0' });
  area.textContent = text;
  const write = (event: ClipboardEvent) => {
    event.preventDefault();
    event.clipboardData?.setData('text/plain', text);
    if (html) event.clipboardData?.setData('text/html', html);
  };
  document.body.append(area);
  area.select();
  document.addEventListener('copy', write);
  try {
    return document.execCommand('copy');
  } finally {
    document.removeEventListener('copy', write);
    area.remove();
  }
}

export async function writeClipboard(text: string, html: string | null = null): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      if (html && typeof ClipboardItem !== 'undefined') await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
      else await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return copyWithSelection(text, html);
    }
  }
  return copyWithSelection(text, html);
}

export async function copy(text: string, okMessage = 'Copiado', html: string | null = null): Promise<void> {
  toast((await writeClipboard(text, html)) ? okMessage : 'No pude copiar; selecciónalo a mano');
}
