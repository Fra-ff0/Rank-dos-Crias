/**
 * Formata timestamp ISO de forma relativa em português brasileiro.
 * Recebe `referenceMs` explicitamente para permanecer 100% pura durante render/SSR.
 */
export function formatRelativeTimePtBR(isoDate: string, referenceMs: number): string {
  const targetMs = Date.parse(isoDate);
  if (Number.isNaN(targetMs)) return "";

  const diffSec = Math.max(0, Math.floor((referenceMs - targetMs) / 1000));
  if (diffSec < 10) return "agora";
  if (diffSec < 60) return `há ${diffSec}s`;

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours}h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "ontem";
  return `há ${diffDays}d`;
}
