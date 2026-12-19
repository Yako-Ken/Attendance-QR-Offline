/**
 * Attendance mode: section setup, live scanning, and review/export.
 *
 * The live screen is a single continuous surface — scanner on the left,
 * the running ledger on the right from 68rem, the last scan and the running
 * count always in view — so a teaching assistant never navigates away between
 * students.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AttendanceRecord, Roster } from '../../types/attendance'
import type { AttendanceQrPayload } from '../../types/qr'
import { useAttendanceSession } from '../../state/useAttendanceSession'
import { useScanner } from '../../state/useScanner'
import { ScannerView } from '../scanner/ScannerView'
import { DeviceConflictDialog } from './DeviceConflictDialog'
import { NoteDialog } from './NoteDialog'
import { ManualAddDialog, type ManualAddDialogProps } from './ManualAddDialog'
import { RosterPanel } from './RosterPanel'
import { EditRecordDialog } from './EditRecordDialog'
import { RecordCards, RecordLedger, RecordTable } from './RecordList'
import { ExportPanel } from '../export/ExportPanel'
import { Dialog, EmptyState, Field, Metric, Notice } from '../ui/primitives'
import { Icon } from '../ui/Icon'
import { SECTION_MAX, validateSectionName } from '../../lib/validation/student'
import { deriveAbsent, sameStudentId } from '../../lib/attendance/engine'
import { loadRoster } from '../../services/storage/repository'
import { formatClock, formatDateTime } from '../../lib/util/time'
import { pulse } from '../../lib/util/haptics'
import { BREAKPOINTS, useMediaQuery } from '../../state/useMediaQuery'
import type { AppSettings, ToastTone } from '../../types/app'
import { getStrings, type Strings } from '../../i18n'

export type AttendanceStage = 'setup' | 'live' | 'review';

export interface AttendanceModeProps {
  readonly settings: AppSettings;
  readonly haptics: boolean;
  readonly onNotify: (tone: ToastTone, title: string, text?: string) => void;
  readonly onClearToasts: () => void;
  readonly initialStage: AttendanceStage;
  readonly onStageChange: (stage: AttendanceStage) => void;
}

export function AttendanceMode({
  settings,
  haptics,
  onNotify,
  onClearToasts,
  initialStage,
  onStageChange,
}: AttendanceModeProps) {
  const locale = settings.locale;
  const t = getStrings(locale);
  const controller = useAttendanceSession(locale);
  const { session } = controller;
  const notePromptOnScan = settings.notePromptOnScan;

  const [stage, setStage] = useState<AttendanceStage>(() =>
    session === null ? 'setup' : initialStage,
  );
  const [sectionName, setSectionName] = useState('');
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [lastScan, setLastScan] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  const [hitToken, setHitToken] = useState(0);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [removing, setRemoving] = useState<AttendanceRecord | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [noteTarget, setNoteTarget] = useState<AttendanceRecord | null>(null);
  const [notePrompted, setNotePrompted] = useState(false);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void loadRoster()
      .then((stored) => {
        if (active) setRoster(stored ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const isWide = useMediaQuery(BREAKPOINTS.scannerSplit);
  const scannerActive = stage === 'live';

  useEffect(() => {
    if (session !== null && stage === 'setup') {
      setStage(initialStage === 'setup' ? 'live' : initialStage);
    }
    // Only reacts when a session appears after mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  const notify = useCallback(
    (tone: ToastTone, title: string, text?: string) => {
      if (haptics) pulse(tone === 'ok' ? 'success' : tone === 'warn' ? 'warning' : 'error');
      onNotify(tone, title, text);
    },
    [haptics, onNotify],
  );

  /**
   * Queue the note dialog.
   *
   * `prompted` marks the post-scan entry point, which offers "Skip" rather than
   * "Cancel" because by that point the student is already recorded.
   */
  const openNote = useCallback(
    (record: AttendanceRecord, prompted = false) => {
      onClearToasts();
      setNoteTarget(record);
      setNotePrompted(prompted);
    },
    [onClearToasts],
  );

  const handleOutcome = useCallback(
    (outcome: { kind: 'accepted'; payload: AttendanceQrPayload } | { kind: 'rejected'; message: string }) => {
      // Scan feedback has one channel: the persistent last-scan banner under
      // the viewfinder (plus haptics). A toast repeating the same message
      // overlaid the header and controls, so outcomes no longer toast.
      if (outcome.kind === 'rejected') {
        setLastScan({ text: outcome.message, tone: 'warn' });
        if (haptics) pulse('warning');
        return;
      }
      const feedback = controller.handleScan(outcome.payload);
      setHitToken((value) => value + 1);

      switch (feedback.kind) {
        case 'added':
          setLastScan({
            text: `${feedback.record.fullName} · ${feedback.record.studentId}`,
            tone: 'ok',
          });
          if (haptics) pulse('success');
          if (notePromptOnScan) openNote(feedback.record, true);
          break;
        case 'duplicate':
          setLastScan({
            text: t.duplicateAt(feedback.record.fullName, formatClock(feedback.record.scannedAt)),
            tone: 'warn',
          });
          if (haptics) pulse('warning');
          break;
        case 'device-conflict':
          setLastScan({ text: t.sameDeviceWait, tone: 'warn' });
          break;
        case 'invalid':
          setLastScan({ text: feedback.message, tone: 'warn' });
          if (haptics) pulse('error');
          break;
      }
    },
    [controller, notePromptOnScan, openNote, t, haptics],
  );

  const handleManualAdd: ManualAddDialogProps['onAdd'] = (draft) => {
    const result = controller.addManualStudent(draft);
    if (result.kind === 'added') {
      setHitToken((value) => value + 1);
      setLastScan({
        text: `${result.record.fullName} · ${result.record.studentId}`,
        tone: 'ok',
      });
      if (haptics) pulse('success');
    } else if (result.kind === 'device-conflict') {
      setLastScan({ text: t.sameDeviceWait, tone: 'warn' });
    }
    return result;
  };

  const scanner = useScanner(scannerActive, settings.keepAwake, handleOutcome, locale);

  /**
   * Decoding is suspended whenever a dialog is on screen, so a student cannot be
   * recorded behind an open decision. The camera preview stays live, which keeps
   * the assistant's context intact.
   */
  const blocked = noteTarget !== null || controller.pendingConflict !== null || manualOpen;
  useEffect(() => {
    scanner.setPaused(blocked);
  }, [blocked, scanner]);

  const stats = controller.stats;
  const metrics = useMemo(
    () => [
      { value: stats.total, label: t.students },
      { value: stats.deviceAlerts, label: t.deviceAlerts, alert: true },
      { value: stats.duplicateAttempts, label: t.duplicateScans, alert: true },
      {
        value: session === null ? 0 : session.records.filter((r) => r.academicYear !== '').length,
        label: t.yearsCaptured,
      },
    ],
    [session, stats, t],
  );

  const begin = (): void => {
    const error = validateSectionName(sectionName, locale);
    setSectionError(error);
    if (error !== null) return;
    controller.start(sectionName, roster?.id);
    setStage('live');
    onStageChange('live');
  };

  const goReview = (): void => {
    onClearToasts();
    setStage('review');
    onStageChange('review');
  };

  const backToLive = (): void => {
    setStage('live');
    onStageChange('live');
  };

  if (session === null || stage === 'setup') {
    return (
      <SectionSetup
        t={t}
        sectionName={sectionName}
        error={sectionError}
        hasStoredSession={session !== null}
        onChange={setSectionName}
        onSubmit={begin}
        onResume={
          session === null
            ? undefined
            : () => {
                setStage('live');
                onStageChange('live');
              }
        }
        onDiscard={session === null ? undefined : () => setDiscarding(true)}
        roster={roster}
        onRosterChange={setRoster}
      />
    );
  }

  return (
    <div className="aq-stack aq-stack--lg">
      <SessionHeader
        t={t}
        sectionName={session.sectionName}
        createdAt={session.createdAt}
        count={stats.total}
        stage={stage}
        onBack={stage === 'review' ? backToLive : undefined}
        onReview={goReview}
        onNewSession={() => setDiscarding(true)}
      />

      <div className="aq-metrics aq-metrics--compact">
        {metrics.map((metric) => (
          <Metric
            key={metric.label}
            value={metric.value}
            label={metric.label}
            alert={metric.alert === true}
          />
        ))}
      </div>

      {stats.deviceAlerts > 0 ? (
        <Notice tone="warn" icon="shield" title={t.deviceAlertsTitle}>
          {t.deviceAlertsBody(stats.deviceAlerts)}
        </Notice>
      ) : null}

      {stage === 'live' ? (
        <div className="aq-split">
          <div className="aq-split__main">
            <ScannerView
              controller={scanner}
              t={t}
              hitToken={hitToken}
              tall={!isWide}
            />

            {lastScan !== null ? (
              <div
                className={`aq-lastscan${lastScan.tone === 'warn' ? ' aq-lastscan--warn' : ''}`}
                role="status"
              >
                <Icon
                  name={lastScan.tone === 'ok' ? 'checkCircle' : 'alert'}
                  size={20}
                  className="aq-lastscan__icon"
                />
                <div className="aq-lastscan__body">
                  <p className="aq-lastscan__title">
                    {lastScan.tone === 'ok' ? t.lastOk : t.lastWarn}
                  </p>
                  <p className="aq-lastscan__text">{lastScan.text}</p>
                </div>
              </div>
            ) : null}

            <div className="aq-row aq-row--wrap">
              <button
                type="button"
                className="aq-btn"
                onClick={() => setManualOpen(true)}
              >
                <Icon name="plus" size={16} />
                {t.addManually}
              </button>
              <button
                type="button"
                className="aq-btn aq-btn--quiet"
                onClick={goReview}
                style={{ flex: '1 1 auto' }}
              >
                <Icon name="search" size={16} />
                {t.reviewCount(stats.total)}
              </button>
              {scanner.status === 'running' ? (
                <button type="button" className="aq-btn" onClick={scanner.stop}>
                  <Icon name="stop" size={16} />
                  {t.stopScanner}
                </button>
              ) : null}
            </div>
          </div>

          <aside className="aq-split__side">
            <div className="aq-card">
              <div className="aq-card__head">
                <span className="aq-card__title">{t.recentScans}</span>
                <span className="aq-chip aq-num">{stats.total}</span>
              </div>
              <div className="aq-card__body aq-card__body--tight">
                {stats.total === 0 ? (
                  <EmptyState icon="users" title={t.noStudents}>
                    {t.noStudentsBody}
                  </EmptyState>
                ) : (
                  <RecordLedger
                    t={t}
                    records={stats.total > 12 ? session.records.slice(-12).reverse() : session.records}
                    sharedDevices={controller.sharedDevices}
                    onEdit={setEditing}
                    onRemove={setRemoving}
                    onNote={(record) => openNote(record, false)}
                  />
                )}
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <ReviewPanel
          t={t}
          controller={controller}
          onEdit={setEditing}
          onRemove={setRemoving}
          onNote={(record) => openNote(record, false)}
          onNotify={notify}
          wide={isWide}
          roster={
            roster?.id === session.rosterId ? roster : null
          }
        />
      )}

      <DeviceConflictDialog
        t={t}
        pending={controller.pendingConflict}
        onAccept={() => {
          const pending = controller.pendingConflict;
          controller.acceptPendingConflict();
          if (pending !== null) {
            notify('warn', t.bothKept, t.bothKeptBody(pending.record.fullName));
            setLastScan({ text: t.withAlert(pending.record.fullName), tone: 'warn' });
          }
        }}
        onRemove={() => {
          const pending = controller.pendingConflict;
          controller.dismissPendingConflict();
          if (pending !== null) {
            notify('warn', t.scanDiscarded, t.scanDiscardedBody(pending.record.fullName));
            setLastScan({ text: t.discardedWait, tone: 'warn' });
          }
        }}
        onCancel={() => {
          controller.dismissPendingConflict();
          notify('info', t.nothingChanged, t.nothingChangedBody);
        }}
      />

      <EditRecordDialog
        t={t}
        record={editing}
        onSubmit={controller.updateRecord}
        onClose={() => setEditing(null)}
      />

      <ManualAddDialog
        t={t}
        locale={locale}
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onAdd={handleManualAdd}
      />

      <NoteDialog
        t={t}
        record={noteTarget}
        prompted={notePrompted}
        onSave={(recordId, note) => {
          controller.setNote(recordId, note);
          setNoteTarget(null);
        }}
        onClose={() => setNoteTarget(null)}
      />

      <Dialog
        open={removing !== null}
        title={t.removeTitle}
        description={removing === null ? undefined : `${removing.fullName} · ${removing.studentId}`}
        onClose={() => setRemoving(null)}
        closeLabel={t.close}
        footer={
          <>
            <button
              type="button"
              className="aq-btn aq-btn--danger"
              onClick={() => {
                if (removing !== null) {
                  controller.removeRecord(removing.id);
                  setRemoving(null);
                  notify('warn', t.recordRemoved, t.sessionUpdated);
                }
              }}
            >
              <Icon name="trash" size={16} />
              {t.removeBtn}
            </button>
            <button type="button" className="aq-btn aq-btn--ghost" onClick={() => setRemoving(null)}>
              {t.keep}
            </button>
          </>
        }
      >
        <p className="aq-text-sm aq-text-muted">{t.removeBody}</p>
      </Dialog>

      <Dialog
        open={discarding}
        title={t.finishTitle}
        description={session === null ? undefined : session.sectionName}
        onClose={() => setDiscarding(false)}
        closeLabel={t.close}
        footer={
          <>
            <button
              type="button"
              className="aq-btn aq-btn--danger"
              onClick={() => {
                controller.discardSession();
                setDiscarding(false);
                setStage('setup');
                onStageChange('setup');
                setSectionName('');
                notify('info', t.sessionDiscarded, t.exportFirst);
              }}
            >
              {t.discardSession}
            </button>
            <button type="button" className="aq-btn aq-btn--ghost" onClick={() => setDiscarding(false)}>
              {t.keepOpen}
            </button>
          </>
        }
      >
        <Notice tone="warn" icon="alert">
          {t.finishWarn}
        </Notice>
      </Dialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section setup                                                              */
/* -------------------------------------------------------------------------- */

interface SectionSetupProps {
  t: Strings;
  sectionName: string;
  error: string | null;
  hasStoredSession: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onResume?: () => void;
  onDiscard?: () => void;
  roster: Roster | null;
  onRosterChange: (roster: Roster | null) => void;
}

function SectionSetup({
  t,
  sectionName,
  error,
  hasStoredSession,
  onChange,
  onSubmit,
  onResume,
  onDiscard,
  roster,
  onRosterChange,
}: SectionSetupProps) {
  return (
    <div className="aq-stack aq-stack--lg aq-section-form">
      <header className="aq-pagehead">
        <h1 className="aq-pagehead__title">{t.sessionTitle}</h1>
        <p className="aq-pagehead__lead">{t.sessionLead}</p>
      </header>

      {hasStoredSession && onResume !== undefined ? (
        <Notice tone="accent" icon="refresh" title={t.recovered}>
          <div className="aq-row aq-row--wrap" style={{ marginTop: 'var(--s-2)' }}>
            <button type="button" className="aq-btn aq-btn--sm aq-btn--primary" onClick={onResume}>
              {t.resume}
            </button>
            {onDiscard !== undefined ? (
              <button type="button" className="aq-btn aq-btn--sm" onClick={onDiscard}>
                {t.discardStart}
              </button>
            ) : null}
          </div>
        </Notice>
      ) : null}

      <div className="aq-card">
        <div className="aq-card__body">
          <Field
            label={t.sectionName}
            error={error ?? undefined}
            hint={t.sectionHint(SECTION_MAX)}
            required
          >
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                className="aq-input aq-input--lg aq-input--mono"
                type="text"
                value={sectionName}
                onChange={(event) => onChange(event.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                placeholder="CS-3-A"
                enterKeyHint="done"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    onSubmit();
                  }
                }}
                dir="ltr"
              />
            )}
          </Field>
        </div>
        <div className="aq-card__foot">
          <button type="button" className="aq-btn aq-btn--primary aq-btn--lg aq-btn--block" onClick={onSubmit}>
            <Icon name="scan" size={18} />
            {t.startAttendance}
          </button>
        </div>
      </div>

      <RosterPanel t={t} roster={roster} onRosterChange={onRosterChange} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Session header                                                             */
/* -------------------------------------------------------------------------- */

interface SessionHeaderProps {
  t: Strings;
  sectionName: string;
  createdAt: string;
  count: number;
  stage: 'live' | 'review';
  onBack?: () => void;
  onReview: () => void;
  onNewSession: () => void;
}

function SessionHeader({
  t,
  sectionName,
  createdAt,
  count,
  stage,
  onBack,
  onReview,
  onNewSession,
}: SessionHeaderProps) {
  return (
    <header className="aq-pagehead">
      <div className="aq-pagehead__row">
        <div className="aq-stack aq-stack--sm">
          <span className="aq-stamp">{sectionName}</span>
          <p className="aq-text-xs aq-text-muted">{formatDateTime(createdAt)}</p>
        </div>
        <div className="aq-row aq-row--wrap">
          {onBack !== undefined ? (
            <button type="button" className="aq-btn aq-btn--sm" onClick={onBack}>
              <span className="aq-flip-rtl" style={{ display: 'inline-flex' }}>
                <Icon name="arrowLeft" size={15} />
              </span>
              {t.liveScanning}
            </button>
          ) : null}
          {stage === 'live' ? (
            <button type="button" className="aq-btn aq-btn--sm" onClick={onReview}>
              <Icon name="search" size={15} />
              {t.review}
            </button>
          ) : null}
          <button type="button" className="aq-btn aq-btn--sm aq-btn--ghost" onClick={onNewSession}>
            <Icon name="plus" size={15} />
            {t.newSession}
          </button>
        </div>
      </div>
      <p className="aq-pagehead__lead">{t.recordedCount(count)}</p>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Review + export                                                            */
/* -------------------------------------------------------------------------- */

interface ReviewPanelProps {
  t: Strings;
  controller: ReturnType<typeof useAttendanceSession>;
  onEdit: (record: AttendanceRecord) => void;
  onRemove: (record: AttendanceRecord) => void;
  onNote: (record: AttendanceRecord) => void;
  onNotify: (tone: ToastTone, title: string, text?: string) => void;
  wide: boolean;
  /** The roster this session was taken from, when it is the loaded roster. */
  roster: Roster | null;
}

function ReviewPanel({
  t,
  controller,
  onEdit,
  onRemove,
  onNote,
  onNotify,
  wide,
  roster,
}: ReviewPanelProps) {
  const session = controller.session;
  if (session === null) return null;
  const stats = controller.stats;

  const absent = roster === null ? null : deriveAbsent(roster.students, session.records);
  const presentCount = roster === null || absent === null ? 0 : roster.students.length - absent.length;
  const unknownCount =
    roster === null
      ? 0
      : session.records.filter(
          (record) => !roster.students.some((student) => sameStudentId(student.studentId, record.studentId)),
        ).length;

  return (
    <div className="aq-stack aq-stack--lg">
      <div className="aq-grid-2">
        <section className="aq-card">
          <div className="aq-card__head">
            <span className="aq-card__title">{t.attendanceRecords}</span>
            <span className="aq-chip aq-num">{stats.total}</span>
          </div>
          <div className="aq-card__body aq-card__body--tight aq-review-records">
            {stats.total === 0 ? (
              <EmptyState icon="users" title={t.nothingRecorded}>
                {t.nothingRecordedBody}
              </EmptyState>
            ) : wide ? (
              <RecordTable
                t={t}
                records={session.records}
                sharedDevices={controller.sharedDevices}
                onEdit={onEdit}
                onRemove={onRemove}
                onNote={onNote}
              />
            ) : (
              <RecordCards
                t={t}
                records={session.records}
                sharedDevices={controller.sharedDevices}
                onEdit={onEdit}
                onRemove={onRemove}
                onNote={onNote}
              />
            )}
          </div>
        </section>

        <section className="aq-card">
          <div className="aq-card__head">
            <span className="aq-card__title">{t.export}</span>
          </div>
          <div className="aq-card__body aq-card__body--tight">
            <ExportPanel
              t={t}
              session={session}
              onNotify={onNotify}
              rosterStudents={roster === null ? undefined : roster.students}
            />
          </div>
        </section>
      </div>

      {roster !== null && absent !== null ? (
        <section className="aq-card">
          <div className="aq-card__head">
            <span className="aq-card__title">{t.absentTitle}</span>
            <span className="aq-chip aq-num">{absent.length}</span>
          </div>
          <div className="aq-card__body aq-stack">
            <p className="aq-text-sm aq-text-muted">
              {t.presentCount(presentCount)} · {t.absentCount(absent.length)}
            </p>
            {unknownCount > 0 ? (
              <Notice tone="warn" icon="alert">
                {t.unknownToRoster(unknownCount)}
              </Notice>
            ) : null}
            {absent.length === 0 ? (
              <EmptyState icon="checkCircle" title={t.rosterAllPresent} />
            ) : (
              <ul className="aq-roster-list">
                {absent.map((student) => (
                  <li key={student.studentId} className="aq-roster-list__row">
                    <span className="aq-roster-list__name">{student.fullName}</span>
                    <span className="aq-num" dir="ltr">
                      {student.studentId}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}
    </div>
  )
}
