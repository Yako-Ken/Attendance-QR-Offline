/**
 * Camera capability detection.
 *
 * Split from `camera.ts` (stream handling) so the app shell can synchronously
 * ask "is there a camera here?" without statically pulling the lazy-loaded
 * stream module into the main chunk.
 */

export type CameraBlocker = 'insecure-context' | 'unsupported' | 'no-camera';

export interface CameraSupport {
  readonly supported: boolean;
  readonly secure: boolean;
  readonly blocker: CameraBlocker | null;
  readonly message: string | null;
}

import type { Locale } from '../../i18n';

const BLOCKER_MESSAGES: Record<Locale, Record<CameraBlocker, string>> = {
  en: {
    'insecure-context':
      'Camera access needs a secure connection. Open the app from localhost or over HTTPS.',
    unsupported: 'This browser does not provide camera access through the web page.',
    'no-camera': 'No usable camera was detected on this device.',
  },
  ar: {
    'insecure-context':
      'الوصول إلى الكاميرا يحتاج اتصالاً آمناً. افتح التطبيق من localhost أو عبر HTTPS.',
    unsupported: 'هذا المتصفح لا يوفر الوصول إلى الكاميرا عبر صفحة الويب.',
    'no-camera': 'لم يتم رصد كاميرا قابلة للاستخدام على هذا الجهاز.',
  },
};

export function cameraBlockerMessage(blocker: CameraBlocker, locale: Locale): string {
  return BLOCKER_MESSAGES[locale][blocker];
}

export function checkCameraSupport(locale: Locale = 'en'): CameraSupport {
  const hasApi =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices !== 'undefined' &&
    typeof navigator.mediaDevices.getUserMedia === 'function';

  if (!hasApi) {
    const insecure = !globalThis.isSecureContext;
    const blocker: CameraBlocker = insecure ? 'insecure-context' : 'unsupported';
    return {
      supported: false,
      secure: !insecure,
      blocker,
      message: cameraBlockerMessage(blocker, locale),
    };
  }

  return { supported: true, secure: globalThis.isSecureContext, blocker: null, message: null };
}
