/**
 * Attendance note.
 *
 * Shown as a dialog when the assistant has opted into a prompt after every
 * recorded scan, and reachable from the note button on any record when the
 * prompt is off. The dialog is the single place a note is written, so the two
 * entry points behave identically.
 */

import { useState, type FormEvent } from 'react'
import type { AttendanceRecord } from '../../types/attendance'
import { NOTE_MAX, normalizeNote } from '../../lib/attendance/engine'
import { Dialog, Field, Notice } from '../ui/primitives'
import { Icon } from '../ui/Icon'
import type { Strings } from '../../i18n'

export interface NoteDialogProps {
  readonly t: Strings;
  readonly record: AttendanceRecord | null;
  /** True when opened by the post-scan prompt rather than by the note button. */
  readonly prompted: boolean;
  readonly onSave: (recordId: string, note: string) => void;
  readonly onClose: () => void;
}

export function NoteDialog({ t, record, prompted, onSave, onClose }: NoteDialogProps) {
  const [value, setValue] = useState('');
  const [seed, setSeed] = useState<string | null>(null);

  // Seed the field when a different record is opened. Comparing against the
  // previous id is the React-idiomatic way to reset state on a prop change.
  if (record !== null && seed !== record.id) {
    setSeed(record.id);
    setValue(record.note);
  }

  const trimmed = normalizeNote(value);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (record === null) return;
    onSave(record.id, trimmed);
  };

  return (
    <Dialog
      open={record !== null}
      title={prompted ? t.noteAdd : t.noteEdit}
      description={
        record === null
          ? undefined
          : t.noteRecorded(record.fullName, record.studentId, record.academicYear)
      }
      onClose={onClose}
      closeLabel={t.close}
      footer={
        <>
          <button type="submit" form="aq-note-form" className="aq-btn aq-btn--primary">
            <Icon name="check" size={16} />
            {t.saveNote}
          </button>
          <button type="button" className="aq-btn aq-btn--ghost" onClick={onClose}>
            {prompted ? t.skipNote : t.cancel}
          </button>
        </>
      }
    >
      <form id="aq-note-form" onSubmit={submit} className="aq-stack" noValidate>
        <Field label={t.noteLabel(NOTE_MAX)} hint={t.noteHint}>
          {({ id, describedBy }) => (
            <textarea
              id={id}
              className="aq-input aq-textarea"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              aria-describedby={describedBy}
              rows={4}
              maxLength={NOTE_MAX}
              autoFocus
              placeholder={t.notePh}
              dir="auto"
            />
          )}
        </Field>

        {trimmed !== value.trim() ? (
          <p className="aq-field__hint">
            {value.length > NOTE_MAX ? t.noteTrimLong(NOTE_MAX) : t.noteTrimSpaces}
          </p>
        ) : null}

        {prompted ? (
          <Notice tone="default" icon="info">
            {t.notePromptInfo}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  );
}