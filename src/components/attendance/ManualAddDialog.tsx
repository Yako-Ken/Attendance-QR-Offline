/**
 * Manual student entry.
 *
 * For the student whose QR will not scan — dead battery, cracked screen. The
 * same validation the student form uses applies here, and a Student ID already
 * in the session is refused inline rather than recorded twice.
 */

import { useState, type FormEvent } from 'react'
import { ACADEMIC_YEARS, academicYearLabel, type AcademicYear } from '../../types/student'
import {
  validateFullName,
  validateStudentId,
  type StudentFieldErrors,
} from '../../lib/validation/student'
import { Dialog, Field } from '../ui/primitives'
import { Icon } from '../ui/Icon'
import type { Locale, Strings } from '../../i18n'
import type { ManualAddResult } from '../../state/useAttendanceSession'

export interface ManualAddDialogProps {
  readonly t: Strings;
  readonly locale: Locale;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onAdd: (draft: {
    fullName: string;
    studentId: string;
    academicYear: AcademicYear;
  }) => ManualAddResult;
}

export function ManualAddDialog({ t, locale, open, onClose, onAdd }: ManualAddDialogProps) {
  return (
    <Dialog
      open={open}
      title={t.manualAddTitle}
      description={t.manualAddHint}
      onClose={onClose}
      closeLabel={t.close}
      footer={
        <>
          <button type="submit" form="aq-manual-add" className="aq-btn aq-btn--primary">
            <Icon name="plus" size={16} />
            {t.addManually}
          </button>
          <button type="button" className="aq-btn aq-btn--ghost" onClick={onClose}>
            {t.cancel}
          </button>
        </>
      }
    >
      {/* Keying on open resets the fields without an effect after render. */}
      <ManualAddForm
        key={open ? 'open' : 'closed'}
        t={t}
        locale={locale}
        onAdd={onAdd}
        onClose={onClose}
      />
    </Dialog>
  );
}

interface ManualAddFormProps {
  readonly t: Strings;
  readonly locale: Locale;
  readonly onAdd: ManualAddDialogProps['onAdd'];
  readonly onClose: () => void;
}

function ManualAddForm({ t, locale, onAdd, onClose }: ManualAddFormProps) {
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [academicYear, setAcademicYear] = useState<AcademicYear>('1');
  const [fieldErrors, setFieldErrors] = useState<StudentFieldErrors | null>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();

    const errors: StudentFieldErrors = {};
    const nameError = validateFullName(fullName, locale);
    if (nameError !== null) errors.fullName = nameError;
    const idError = validateStudentId(studentId, locale);
    if (idError !== null) errors.studentId = idError;
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const result = onAdd({ fullName, studentId, academicYear });
    if (result.kind === 'added' || result.kind === 'device-conflict') {
      onClose();
      return;
    }
    setFieldErrors({ studentId: t.duplicateStudentError });
  };

  return (
    <form id="aq-manual-add" onSubmit={submit} className="aq-stack" noValidate>
      <Field label={t.fullName} error={fieldErrors?.fullName} required>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            className="aq-input"
            type="text"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            autoComplete="off"
            autoFocus
            dir="auto"
            placeholder={t.fullNamePh}
          />
        )}
      </Field>

      <Field
        label={t.studentId}
        error={fieldErrors?.studentId}
        hint={t.studentIdHint}
        required
      >
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            className="aq-input aq-input--mono"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            value={studentId}
            onChange={(event) => setStudentId(event.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            placeholder="001234"
            dir="ltr"
          />
        )}
      </Field>

      <Field label={t.year} hint={t.yearHint} required>
        {({ id, describedBy, invalid }) => (
          <select
            id={id}
            className="aq-input aq-input--mono"
            value={academicYear}
            onChange={(event) => setAcademicYear(event.target.value as AcademicYear)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          >
            {ACADEMIC_YEARS.map((year) => (
              <option key={year} value={year}>
                {academicYearLabel(year)}
              </option>
            ))}
          </select>
        )}
      </Field>
    </form>
  );
}
