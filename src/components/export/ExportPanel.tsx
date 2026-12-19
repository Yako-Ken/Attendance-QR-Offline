/**
 * Export panel.
 *
 * The workbook is built in the browser on demand — the XLSX code is dynamically
 * imported so a student who only ever shows a QR never downloads it. The exact
 * column list and the file name are both shown before export, because "what
 * will the university see, and what will it be called" are the two questions a
 * teaching assistant actually needs answered.
 */

import { useCallback, useMemo, useState } from 'react'
import type { AttendanceSession, RosterStudent } from '../../types/attendance'
import type { ToastTone } from '../../types/app'
import { EXPORT_COLUMNS, FORBIDDEN_EXPORT_TOKENS } from '../../services/export/columns'
import { attendanceFileNameWithTime } from '../../lib/util/filename'
import { sanitizeExportName } from '../../lib/util/exportName'
import { formatDateTime, localDateStamp } from '../../lib/util/time'
import { Field } from '../ui/primitives'
import { Icon } from '../ui/Icon'
import type { Strings } from '../../i18n'

export interface ExportPanelProps {
  readonly t: Strings;
  readonly session: AttendanceSession;
  /** When supplied, roster students absent from the session export as Absent rows. */
  readonly rosterStudents?: readonly RosterStudent[];
  readonly onNotify: (tone: ToastTone, title: string, text?: string) => void;
}


export function ExportPanel({ t, session, rosterStudents, onNotify }: ExportPanelProps) {
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);

  const generated = useMemo(() => {
    const created = new Date(session.createdAt);
    const stamp = localDateStamp(created);
    const time = created.toTimeString().slice(0, 5).replace(':', '');
    return attendanceFileNameWithTime(session.sectionName, stamp, time === '' ? '0000' : time);
  }, [session]);

  const [fileName, setFileName] = useState(generated);
  const [touched, setTouched] = useState(false);

  // Follow the section until the assistant edits the name themselves, after
  // which their choice wins for the rest of the session.
  const effectiveName = touched ? fileName : generated;
  const cleanName = sanitizeExportName(effectiveName);
  const invalid = cleanName === null;

  const build = useCallback(async (): Promise<Uint8Array> => {
    const { buildAttendanceWorkbook: build } = await import(
      '../../services/export/attendanceWorkbook'
    );
    return build(session, formatDateTime, new Date(), { roster: rosterStudents }).bytes;
  }, [session, rosterStudents]);

  const run = useCallback(
    async (mode: 'download' | 'share'): Promise<void> => {
      if (session.records.length === 0) {
        onNotify('warn', t.nothingToExport, t.nothingToExportBody);
        return;
      }
      if (invalid) {
        onNotify('warn', t.fileNameUnusable, t.fileNameUnusableBody);
        return;
      }

      setBusy(mode);
      try {
        const bytes = await build();

        // Defence in depth: the unit tests assert this, and the guard catches a
        // regression before a file leaves the device.
        const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        const leaked = FORBIDDEN_EXPORT_TOKENS.find((token) => decoded.includes(token));
        if (leaked !== undefined) {
          onNotify('danger', t.exportBlocked, t.exportBlockedBody);
          return;
        }

        if (mode === 'share') {
          const { createWorkbookBlob, shareOrDownload } = await import(
            '../../services/export/deliver'
          );
          const result = await shareOrDownload(
            createWorkbookBlob(bytes),
            cleanName,
            `Attendance ${session.sectionName}`,
          );
          if (!result.ok) {
            onNotify(
              'warn',
              result.reason === 'cancelled' ? t.shareCancelled : t.shareUnavailable,
              result.reason === 'cancelled' ? undefined : t.shareDownloaded,
            );
            return;
          }
          onNotify(
            'ok',
            result.method === 'share' ? t.workbookShared : t.workbookDownloaded,
            result.method === 'share' ? undefined : t.workbookDownloadedBody,
          );
          return;
        }

        const { downloadWorkbook } = await import('../../services/export/deliver');
        const result = downloadWorkbook(bytes, cleanName);
        if (!result.ok) {
          onNotify('danger', t.excelFailSave, result.reason);
          return;
        }
        onNotify('ok', t.excelSaved, t.excelSavedBody(session.records.length, cleanName));
      } catch {
        onNotify('danger', t.excelFailGen, t.excelFailBody);
      } finally {
        setBusy(null);
      }
    },
    [build, cleanName, invalid, onNotify, session.records.length, session.sectionName, t],
  );

  return (
    <div className="aq-export">
      <Field
        label={t.fileName}
        error={invalid ? t.fileNameInvalid : undefined}
        hint={t.fileNameHint}
      >
        {({ id, describedBy, invalid: fieldInvalid }) => (
          <input
            id={id}
            className="aq-input aq-filename-input"
            type="text"
            value={effectiveName}
            onChange={(event) => {
              setTouched(true);
              setFileName(event.target.value);
            }}
            aria-describedby={describedBy}
            aria-invalid={fieldInvalid}
            spellCheck={false}
            dir="ltr"
          />
        )}
      </Field>

      <div>
        <p className="aq-label">{t.columns}</p>
        <p
          className="aq-text-xs aq-text-muted"
          dir="ltr"
          style={{ textAlign: 'left', fontSize: 'var(--text-2xs)' }}
        >
          {EXPORT_COLUMNS.join(' · ')}
        </p>
        <p className="aq-text-xs aq-text-muted" style={{ marginTop: 'var(--s-2)' }}>
          {t.columnsNote}
        </p>
      </div>

      <div className="aq-row">
        <button
          type="button"
          className="aq-btn aq-btn--primary"
          onClick={() => void run('download')}
          disabled={busy !== null}
          style={{ flex: '1 1 0', minWidth: 0 }}
        >
          {busy === 'download' ? <span className="aq-btn__spinner" aria-hidden="true" /> : null}
          <Icon name="download" size={17} />
          {t.downloadExcel}
        </button>
        <button
          type="button"
          className="aq-btn"
          onClick={() => void run('share')}
          disabled={busy !== null}
          style={{ flex: '1 1 0', minWidth: 0 }}
        >
          {busy === 'share' ? <span className="aq-btn__spinner" aria-hidden="true" /> : null}
          <Icon name="share" size={17} />
          {t.shareExcel}
        </button>
      </div>

      <p className="aq-text-xs aq-text-muted">{t.shareFallback}</p>
    </div>
  );
}
