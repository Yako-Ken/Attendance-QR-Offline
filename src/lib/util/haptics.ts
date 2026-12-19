/**
 * Device vibration feedback.
 *
 * Kept separate from the export/delivery services: haptics is used on every
 * scan, while file delivery should stay lazy-loadable.
 */

/** Short haptic pulse; silently absent on devices without a vibrator. */
export function pulse(kind: 'success' | 'warning' | 'error'): void {
  if (typeof navigator.vibrate !== 'function') return;
  const pattern = kind === 'success' ? 18 : kind === 'warning' ? [22, 60, 22] : [40, 70, 40];
  try {
    navigator.vibrate(pattern);
  } catch {
    /* Vibration is a nicety, never a requirement. */
  }
}
