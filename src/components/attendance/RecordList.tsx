/**
 * Attendance records: a compact ledger rail on small screens, a real table from
 * 64rem. Both carry the same fields and the same actions, so nothing is hidden
 * on a phone and nothing requires horizontal scrolling on a laptop.
 */

import type { AttendanceRecord } from '../../types/attendance'
import { formatClock, formatDateTime } from '../../lib/util/time'
import { Icon } from '../ui/Icon'
import type { Strings } from '../../i18n'

export interface RecordListProps {
  readonly t: Strings;
  readonly records: readonly AttendanceRecord[];
  readonly sharedDevices: ReadonlySet<string>;
  readonly dense?: boolean;
  readonly onEdit: (record: AttendanceRecord) => void;
  readonly onRemove: (record: AttendanceRecord) => void;
  readonly onNote: (record: AttendanceRecord) => void;
}

function flagged(record: AttendanceRecord, shared: ReadonlySet<string>): boolean {
  return record.duplicateDeviceFlag || shared.has(record.deviceId.toLowerCase());
}

export function DeviceWarningChip({ label }: { label: string }) {
  return (
    <span className="aq-status aq-status--warn">
      <Icon name="alert" size={12} />
      {label}
    </span>
  );
}

export function NoteChip({ note }: { note: string }) {
  if (note === '') return null;
  return (
    <span className="aq-note-chip" title={note}>
      <Icon name="note" size={12} />
      <span className="aq-visually-nowrap">{note}</span>
    </span>
  );
}

interface ActionsProps {
  readonly t: Strings;
  readonly record: AttendanceRecord;
  readonly onEdit: (record: AttendanceRecord) => void;
  readonly onRemove: (record: AttendanceRecord) => void;
  readonly onNote: (record: AttendanceRecord) => void;
}

function ActionButtons({ t, record, onEdit, onRemove, onNote }: ActionsProps) {
  return (
    <div className="aq-ledger__actions">
      <button
        type="button"
        className="aq-iconbtn"
        style={{ width: '2.75rem', height: '2.75rem' }}
        onClick={() => onNote(record)}
        aria-label={t.addNoteFor(record.fullName)}
        title={record.note === '' ? t.noteAdd : record.note}
      >
        <Icon name="note" size={15} />
      </button>
      <button
        type="button"
        className="aq-iconbtn"
        style={{ width: '2.75rem', height: '2.75rem' }}
        onClick={() => onEdit(record)}
        aria-label={t.editAria(record.fullName)}
        title={t.editAria(record.fullName)}
      >
        <Icon name="edit" size={15} />
      </button>
      <button
        type="button"
        className="aq-iconbtn aq-iconbtn--danger"
        style={{ width: '2.75rem', height: '2.75rem' }}
        onClick={() => onRemove(record)}
        aria-label={t.removeAria(record.fullName)}
        title={t.removeAria(record.fullName)}
      >
        <Icon name="trash" size={15} />
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Mobile ledger rail                                                         */
/* -------------------------------------------------------------------------- */

export function RecordLedger({
  t,
  records,
  sharedDevices,
  dense = false,
  onEdit,
  onRemove,
  onNote,
}: RecordListProps) {
  const visible = dense ? records.slice(0, 12) : records;
  return (
    <div className="aq-ledger">
      {visible.map((record, index) => (
        <div className="aq-ledger__item" key={record.id}>
          <span className="aq-ledger__num">{index + 1}</span>
          <div className="aq-ledger__body">
            <span className="aq-ledger__name">{record.fullName}</span>
            <span className="aq-ledger__meta">
              <span className="aq-mono aq-visually-nowrap">{record.studentId}</span>
              <span className="aq-visually-nowrap">{t.yearShort(record.academicYear)}</span>
              <span className="aq-num aq-visually-nowrap">{formatClock(record.scannedAt)}</span>
              {flagged(record, sharedDevices) ? <DeviceWarningChip label={t.sameDevice} /> : null}
            </span>
            <NoteChip note={record.note} />
          </div>
          <ActionButtons t={t} record={record} onEdit={onEdit} onRemove={onRemove} onNote={onNote} />
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Mobile record cards                                                        */
/* -------------------------------------------------------------------------- */

export function RecordCards({
  t,
  records,
  sharedDevices,
  onEdit,
  onRemove,
  onNote,
}: RecordListProps) {
  return (
    <div className="aq-records">
      {records.map((record, index) => (
        <div className="aq-record" key={record.id}>
          <span className="aq-ledger__num">{index + 1}</span>
          <div className="aq-record__body">
            <span className="aq-record__name">{record.fullName}</span>
            <span className="aq-record__meta">
              <span className="aq-mono aq-visually-nowrap">{record.studentId}</span>
              <span className="aq-visually-nowrap">{t.yearShort(record.academicYear)}</span>
              <span className="aq-num aq-visually-nowrap">{formatClock(record.scannedAt)}</span>
              {flagged(record, sharedDevices) ? <DeviceWarningChip label={t.sameDevice} /> : null}
            </span>
            <NoteChip note={record.note} />
            <div className="aq-record__actions" style={{ marginTop: 'var(--s-2)' }}>
              <ActionButtons t={t} record={record} onEdit={onEdit} onRemove={onRemove} onNote={onNote} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Desktop table                                                              */
/* -------------------------------------------------------------------------- */

export function RecordTable({ t, records, sharedDevices, onEdit, onRemove, onNote }: RecordListProps) {
  return (
    <div className="aq-table-wrap">
      <table className="aq-table">
        <caption className="aq-sr">{t.tableCaption}</caption>
        <thead>
          <tr>
            <th scope="col" className="aq-table__index">
              #
            </th>
            <th scope="col">{t.thName}</th>
            <th scope="col">{t.thId}</th>
            <th scope="col">{t.thYear}</th>
            <th scope="col">{t.thAt}</th>
            <th scope="col">{t.thNote}</th>
            <th scope="col" className="aq-table__actions">
              {t.thActions}
            </th>
          </tr>
        </thead>
        <tbody>
          {records.map((record, index) => (
            <tr key={record.id}>
              <td className="aq-table__index">{index + 1}</td>
              <td className="aq-table__name">
                <span className="aq-row" style={{ gap: 'var(--s-2)' }}>
                  <span>{record.fullName}</span>
                  {flagged(record, sharedDevices) ? <DeviceWarningChip label={t.sameDevice} /> : null}
                </span>
              </td>
              <td className="aq-table__id">{record.studentId}</td>
              <td className="aq-num">{record.academicYear}</td>
              <td className="aq-num">{formatDateTime(record.scannedAt)}</td>
              <td className="aq-table__note">{record.note === '' ? '—' : record.note}</td>
              <td className="aq-table__actions">
                <ActionButtons t={t} record={record} onEdit={onEdit} onRemove={onRemove} onNote={onNote} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}