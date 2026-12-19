/**
 * The student QR pass.
 *
 * The symbol is rendered to a canvas at an integer module size with a
 * four-module quiet zone, which is what makes it read reliably from another
 * phone at lecture distance. It re-renders whenever the profile, the available
 * space, or the pixel ratio changes, and never touches the network.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { StudentProfile } from '../../types/student'
import { QR_ROTATION_MS } from '../../types/qr'
import { buildAttendanceQr, serialiseAttendanceQr } from '../../lib/validation/qr'
import { encodeQrCached } from '../../services/qr/encode'
import { renderQrToCanvas } from '../../services/qr/render'
import { Icon } from '../ui/Icon'
import type { Strings } from '../../i18n'

export interface StudentQrCardProps {
  readonly profile: StudentProfile;
  readonly deviceId: string;
  readonly onEdit: () => void;
  readonly t: Strings;
}

const MIN_EDGE = 208;
const MAX_EDGE = 420;

export function StudentQrCard({ profile, deviceId, onEdit, t }: StudentQrCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [edge, setEdge] = useState(280);
  const [issuedAt, setIssuedAt] = useState(() => Date.now());

  /**
   * The symbol is reissued on a short cycle so that a screenshot taken a
   * minute ago is refused when it is later scanned. Background tabs have
   * their timers throttled, so the symbol is also refreshed the moment the tab
   * becomes visible again.
   */
  useEffect(() => {
    const reissue = (): void => setIssuedAt(Date.now());
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') reissue();
    };
    const timer = window.setInterval(reissue, QR_ROTATION_MS);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', reissue);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', reissue);
    };
  }, []);

  const payloadText = useMemo(() => {
    try {
      return serialiseAttendanceQr(
        buildAttendanceQr({
          name: profile.fullName,
          studentId: profile.studentId,
          academicYear: profile.academicYear,
          deviceId,
          issuedAt,
        }),
      );
    } catch {
      return '';
    }
  }, [deviceId, issuedAt, profile.academicYear, profile.fullName, profile.studentId]);

  // Encoding is a pure function of the payload, so it is derived during render
  // rather than pushed into state from an effect.
  const symbol = useMemo(() => {
    if (payloadText === '') return { matrix: null, version: 0 };
    try {
      const matrix = encodeQrCached(payloadText);
      return { matrix, version: matrix.version };
    } catch {
      return { matrix: null, version: 0 };
    }
  }, [payloadText]);

  // Painting the canvas is a genuine side effect and belongs in a layout
  // effect, so it lands in the same frame as the layout it depends on.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || symbol.matrix === null) return;
    try {
      renderQrToCanvas(canvas, symbol.matrix, { targetCssSize: edge });
    } catch {
      /* A missing 2D context leaves the previous symbol in place. */
    }
  }, [edge, symbol.matrix]);

  // The symbol must fit the viewport in portrait and use the available width in
  // landscape or on a tablet, so the drawn edge is measured, not assumed.
  useEffect(() => {
    const frame = frameRef.current;
    if (frame === null) return;

    const measure = (): void => {
      const styles = getComputedStyle(frame);
      const horizontal =
        frame.clientWidth -
        parseFloat(styles.paddingLeft || '0') -
        parseFloat(styles.paddingRight || '0');
      const vertical =
        frame.clientHeight -
        parseFloat(styles.paddingTop || '0') -
        parseFloat(styles.paddingBottom || '0');
      const available = Math.min(horizontal, vertical);
      if (available <= 0) return;
      setEdge(Math.round(Math.min(MAX_EDGE, Math.max(MIN_EDGE, available))));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const failed = payloadText !== '' && symbol.matrix === null;

  return (
    <div className="aq-pass">
      <div className="aq-pass__frame" ref={frameRef}>
        <div className="aq-pass__quiet" aria-hidden="true" />
        <canvas
          ref={canvasRef}
          className="aq-pass__canvas"
          role="img"
          aria-label={t.qrAria(profile.fullName, profile.studentId, profile.academicYear)}
        />
      </div>

      <div className="aq-pass__meta">
        <div className="aq-kv">
          <span className="aq-kv__k">{t.qrName}</span>
          <span className="aq-kv__v aq-pass__name">{profile.fullName}</span>
        </div>
        <div className="aq-pass__ids">
          <div className="aq-kv">
            <span className="aq-kv__k">{t.qrId}</span>
            <span className="aq-kv__v aq-mono">{profile.studentId}</span>
          </div>
          <div className="aq-kv">
            <span className="aq-kv__k">{t.qrYear}</span>
            <span className="aq-kv__v aq-num">{profile.academicYear}</span>
          </div>
        </div>
      </div>

      {failed ? (
        <p className="aq-field__err" role="alert">
          <Icon name="alertCircle" size={14} />
          <span>{t.qrFail}</span>
        </p>
      ) : null}

      <p className="aq-pass__hint">
        <Icon name="info" size={14} />
        <span>{t.qrHint}</span>
      </p>

      <button type="button" className="aq-btn aq-btn--quiet aq-btn--block" onClick={onEdit}>
        <Icon name="edit" size={16} />
        {t.editDetails}
      </button>
    </div>
  )
}
