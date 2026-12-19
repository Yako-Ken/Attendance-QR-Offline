/** Same-device conflict dialog: the teaching assistant decides, never the app. */

import { Dialog, Notice } from '../ui/primitives'
import { Icon } from '../ui/Icon'
import type { AttendanceRecord } from '../../types/attendance'
import type { PendingConflict } from '../../state/useAttendanceSession'
import type { Strings } from '../../i18n'

export interface DeviceConflictDialogProps {
  readonly t: Strings;
  readonly pending: PendingConflict | null;
  readonly onAccept: () => void;
  readonly onRemove: () => void;
  readonly onCancel: () => void;
}

function RecordLine({
  record,
  tone,
  label,
}: {
  record: AttendanceRecord;
  tone: 'existing' | 'current';
  label: string;
}) {
  return (
    <li className="aq-row aq-row--between aq-row--wrap aq-conflict__row">
      <span className="aq-row" style={{ gap: 'var(--s-3)' }}>
        <Icon
          name={tone === 'current' ? 'scan' : 'student'}
          size={16}
          style={{ color: tone === 'current' ? 'var(--warn)' : 'var(--ink-3)' }}
        />
        <span className="aq-stack aq-stack--sm" style={{ gap: 0 }}>
          <span style={{ fontWeight: 640, fontSize: 'var(--text-sm)' }}>{record.fullName}</span>
          <span className="aq-text-xs aq-text-muted aq-mono">{record.studentId}</span>
        </span>
      </span>
      <span className="aq-chip aq-chip--warn">{label}</span>
    </li>
  )
}

export function DeviceConflictDialog({
  t,
  pending,
  onAccept,
  onRemove,
  onCancel,
}: DeviceConflictDialogProps) {
  return (
    <Dialog
      open={pending !== null}
      tone="warn"
      title={t.conflictTitle}
      description={t.conflictDesc}
      onClose={onCancel}
      closeLabel={t.close}
      warningLabel={t.warning}
      footer={
        <>
          <button type="button" className="aq-btn aq-btn--primary" onClick={onAccept}>
            <Icon name="check" size={16} />
            {t.acceptBoth}
          </button>
          <button type="button" className="aq-btn aq-btn--danger" onClick={onRemove}>
            <Icon name="x" size={16} />
            {t.removeNew}
          </button>
          <button type="button" className="aq-btn aq-btn--ghost" onClick={onCancel}>
            {t.cancelKeep}
          </button>
        </>
      }
    >
      {pending === null ? null : (
        <>
          <ul className="aq-conflict__list">
            {pending.conflicts.map((record) => (
              <RecordLine key={record.id} record={record} tone="existing" label={t.conflictListOld} />
            ))}
            <RecordLine record={pending.record} tone="current" label={t.conflictListNew} />
          </ul>
          <Notice
            tone="warn"
            icon="shield"
            title={t.conflictWhat}
          >
            {t.conflictExplain}
          </Notice>
        </>
      )}
    </Dialog>
  )
}