/**
 * Dispara feedback tátil curto no Android (Chrome/WebView) sem lançar erro no iOS Safari,
 * onde `navigator.vibrate` não é suportado.
 */
export function triggerHaptic(durationMs = 25): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    navigator.vibrate(durationMs);
  } catch {
    // Silencioso em navegadores restritivos
  }
}
