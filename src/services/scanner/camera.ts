/**
 * Camera access.
 *
 * `getUserMedia` is only exposed in a Secure Context: HTTPS, or `localhost`.
 * An `file://` page is *not* a secure context, so a double-clicked HTML file
 * genuinely cannot open a camera. Rather than pretending otherwise, the scanner
 * reports the exact reason and what to do about it.
 */

import type { Locale } from '../../i18n';
import { cameraBlockerMessage, checkCameraSupport, type CameraBlocker } from './support';

export type CameraStartResult =
  | { readonly ok: true; readonly stream: MediaStream }
  | { readonly ok: false; readonly blocker: CameraBlocker; readonly message: string };

const FAILURE_MESSAGES: Record<
  Locale,
  {
    denied: string;
    missing: string;
    insecure: string;
    failed: string;
    unsupportedRequest: string;
    busy: string;
  }
> = {
  en: {
    denied: 'Camera access was blocked. Allow the camera for this site in your browser settings.',
    missing: 'No camera was found on this device.',
    insecure: 'The camera stream could not be opened because the connection is not secure.',
    failed: 'The camera could not be started. Close any other app using it and try again.',
    unsupportedRequest: 'The camera did not accept the requested settings.',
    busy: 'The camera is already in use by another application.',
  },
  ar: {
    denied: 'تم حظر الوصول إلى الكاميرا. اسمح بالكاميرا لهذا الموقع في إعدادات المتصفح.',
    missing: 'لم يتم العثور على كاميرا على هذا الجهاز.',
    insecure: 'تعذّر فتح بث الكاميرا لأن الاتصال غير آمن.',
    failed: 'تعذّر تشغيل الكاميرا. أغلق أي تطبيق آخر يستخدمها وحاول مجدداً.',
    unsupportedRequest: 'الكاميرا لم تقبل الإعدادات المطلوبة.',
    busy: 'الكاميرا مستخدمة بالفعل بواسطة تطبيق آخر.',
  },
};

function classify(error: unknown, locale: Locale): { blocker: CameraBlocker; message: string } {
  const messages = FAILURE_MESSAGES[locale];
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return { blocker: 'unsupported', message: messages.denied };
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return { blocker: 'no-camera', message: messages.missing };
    case 'NotReadableError':
    case 'TrackStartError':
      return { blocker: 'no-camera', message: messages.busy };
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return { blocker: 'no-camera', message: messages.unsupportedRequest };
    case 'InsecureContext':
      return { blocker: 'insecure-context', message: messages.insecure };
    default:
      return { blocker: 'no-camera', message: messages.failed };
  }
}

export interface CameraOptions {
  readonly facingMode: 'environment' | 'user';
  readonly locale?: Locale;
}

export async function startCamera(options: CameraOptions): Promise<CameraStartResult> {
  const locale = options.locale ?? 'en';
  const support = checkCameraSupport(locale);
  if (!support.supported && support.blocker !== null) {
    return {
      ok: false,
      blocker: support.blocker,
      message: support.message ?? cameraBlockerMessage('unsupported', locale),
    };
  }

  if (!globalThis.isSecureContext) {
    return {
      ok: false,
      blocker: 'insecure-context',
      message: cameraBlockerMessage('insecure-context', locale),
    };
  }

  const attempts: MediaStreamConstraints[] = [
    {
      audio: false,
      video: {
        facingMode: { ideal: options.facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    },
    {
      audio: false,
      video: { facingMode: options.facingMode },
    },
    // Last resort: let the browser choose any camera at all.
    { audio: false, video: true },
  ];

  let lastError: unknown = null;
  for (const constraints of attempts) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      return { ok: true, stream };
    } catch (error) {
      lastError = error;
      if (error instanceof DOMException && error.name === 'NotAllowedError') break;
    }
  }

  const { blocker, message } = classify(lastError, locale);
  return { ok: false, blocker, message };
}

export function attachStream(video: HTMLVideoElement, stream: MediaStream): void {
  video.srcObject = stream;
  video.setAttribute('playsinline', 'true');
  video.muted = true;
  void video.play().catch(() => {
    /* Autoplay can be blocked; expose the native controls so the user can press play. */
    video.controls = true;
  });
}

export async function setTorch(stream: MediaStream, enabled: boolean): Promise<boolean> {
  const track = stream.getVideoTracks()[0];
  if (track === undefined) return false;
  try {
    const capabilities = track.getCapabilities() as MediaTrackCapabilities & {
      torch?: boolean;
    };
    if (capabilities.torch !== true) return false;
    await track.applyConstraints({ advanced: [{ torch: enabled }] } as unknown as MediaTrackConstraints);
    return true;
  } catch {
    return false;
  }
}

/** Keep the screen awake while scanning, where the browser supports it. */
export async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  const nav = navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
  };
  if (typeof nav.wakeLock?.request !== 'function') return null;
  try {
    return await nav.wakeLock.request('screen');
  } catch {
    return null;
  }
}