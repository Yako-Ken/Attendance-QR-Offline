/**
 * Student setup and pass.
 *
 * Designed mobile-first: one column, 44px targets, a native select for the
 * academic year (the platform picker is both faster and more accessible than a
 * custom list on a phone), and the QR pass sized to the viewport.
 */

import { useState, type FormEvent } from 'react'
import {
  draftFromProfile,
  useStudentProfile,
} from '../../state/useStudentProfile'
import { StudentQrCard } from '../qr/StudentQrCard'
import { Dialog, Field, Notice } from '../ui/primitives'
import { Icon } from '../ui/Icon'
import type { StudentDraft, StudentFieldErrors } from '../../lib/validation/student'
import type { Locale, Strings } from '../../i18n'

export interface StudentModeProps {
  readonly deviceId: string;
  readonly t: Strings;
  readonly locale: Locale;
}

export function StudentMode({ deviceId, t, locale }: StudentModeProps) {
  const { profile, status, save, clear } = useStudentProfile(locale);
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<StudentFieldErrors | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  if (status === 'loading') {
    return <div className="aq-stack" aria-busy="true" />;
  }

  if (profile === null || editing) {
    return (
      <StudentForm
        // Remounting on the profile id resets the form from the saved values
        // without an effect that writes state after render.
        key={profile === null ? 'new' : profile.id}
        t={t}
        initial={draftFromProfile(profile)}
        errors={errors}
        onSubmit={(nextDraft) => {
          const result = save(nextDraft);
          setErrors(result);
          if (result === null) setEditing(false);
        }}
        onCancel={editing && profile !== null ? () => setEditing(false) : undefined}
      />
    );
  }

  return (
    <div className="aq-student-layout">
      <div className="aq-stack">
        <StudentQrCard
          profile={profile}
          deviceId={deviceId}
          t={t}
          onEdit={() => {
            setErrors(null);
            setEditing(true);
          }}
        />
        <button
          type="button"
          className="aq-btn aq-btn--ghost"
          onClick={() => setConfirmingClear(true)}
        >
          <Icon name="trash" size={16} />
          {t.clearProfile}
        </button>
      </div>

      <Dialog
        open={confirmingClear}
        title={t.clearProfile}
        onClose={() => setConfirmingClear(false)}
        closeLabel={t.close}
        footer={
          <>
            <button
              type="button"
              className="aq-btn aq-btn--danger"
              onClick={() => {
                clear();
                setConfirmingClear(false);
                setEditing(false);
                setErrors(null);
              }}
            >
              <Icon name="trash" size={16} />
              {t.clearProfile}
            </button>
            <button
              type="button"
              className="aq-btn aq-btn--ghost"
              onClick={() => setConfirmingClear(false)}
            >
              {t.cancel}
            </button>
          </>
        }
      >
        <p className="aq-text-sm aq-text-muted">{t.clearProfileConfirm}</p>
      </Dialog>
    </div>
  );
}

interface StudentFormProps {
  readonly t: Strings;
  readonly initial: StudentDraft;
  readonly errors: StudentFieldErrors | null;
  readonly onSubmit: (draft: StudentDraft) => void;
  readonly onCancel?: () => void;
}

function StudentForm({ t, initial, errors, onSubmit, onCancel }: StudentFormProps) {
  const [draft, setDraft] = useState<StudentDraft>(initial);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    onSubmit(draft);
  };

  const update = (patch: Partial<StudentDraft>): void => {
    setDraft({ ...draft, ...patch });
  };

  return (
    <form className="aq-stack aq-stack--lg aq-form" onSubmit={submit} noValidate>
      <header className="aq-pagehead">
        <h1 className="aq-pagehead__title">{t.studentTitle}</h1>
        <p className="aq-pagehead__lead">{t.studentLead}</p>
      </header>

      <div className="aq-card">
        <div className="aq-card__body aq-stack">
          <Field label={t.fullName} error={errors?.fullName} required>
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                className="aq-input aq-input--lg"
                type="text"
                value={draft.fullName}
                onChange={(event) => update({ fullName: event.target.value })}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                autoComplete="name"
                enterKeyHint="next"
                dir="auto"
                placeholder={t.fullNamePh}
              />
            )}
          </Field>

          <Field
            label={t.studentId}
            error={errors?.studentId}
            hint={t.studentIdHint}
            required
          >
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                className="aq-input aq-input--lg aq-input--mono"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                value={draft.studentId}
                onChange={(event) => update({ studentId: event.target.value })}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                enterKeyHint="next"
                placeholder="001234"
                dir="ltr"
              />
            )}
          </Field>

          <Field
            label={t.year}
            error={errors?.academicYear}
            hint={t.yearHint}
            required
          >
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                className="aq-input aq-input--lg aq-input--mono aq-input--year"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={2}
                value={draft.academicYear}
                onChange={(event) => update({ academicYear: event.target.value })}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                enterKeyHint="done"
                placeholder="3"
                dir="ltr"
              />
            )}
          </Field>
        </div>

        <div className="aq-card__foot aq-stack aq-stack--sm">
          <button type="submit" className="aq-btn aq-btn--primary aq-btn--lg aq-btn--block">
            <Icon name="check" size={18} />
            {t.saveQr}
          </button>
          {onCancel !== undefined ? (
            <button type="button" className="aq-btn aq-btn--ghost aq-btn--block" onClick={onCancel}>
              {t.cancel}
            </button>
          ) : null}
        </div>
      </div>

      <Notice tone="default" icon="lock">
        {t.lockNote}
      </Notice>
    </form>
  );
}