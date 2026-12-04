export const compact = (amount: number | null | undefined): string => new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 }).format(amount || 0);

export function ago(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 60) return 'recién';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `hace ${hours} h`;
  return `hace ${Math.round(hours / 24)} días`;
}

export const tokensM = (amount: number): string => `${Math.floor(amount / 1_000_000).toLocaleString('es')} M`;

export const plural = (amount: number, one: string, many: string): string => `${amount} ${amount === 1 ? one : many}`;
