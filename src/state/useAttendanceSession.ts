/**
 * Attendance session controller.
 *
 * All decisions live in `lib/attendance/engine`; this hook only sequences them
 * and keeps the session persisted. The teaching assistant's three-way choice on
 * a same-device conflict is held as *pending* state: nothing is written to the
 * session until the choice is made, so cancelling can never mutate attendance.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AttendanceRecord,
  AttendanceSession,
  EditResult,
  SessionStats,
} from '../types/attendance'
import type { AttendanceQrPayload } from '../types/qr'
import {
  appendConflictingRecord,
  appendRecord,
  computeSessionStats,
  createSession,
  editRecordInSession,
  evaluateManualAdd,
  evaluateScan,
  setRecordNote,
  sharedDeviceIds,
} from '../lib/attendance/engine'
import type { AcademicYear } from '../types/student'
import { normalizeName, normalizeSectionName, normalizeStudentId } from '../lib/validation/student'
import { getStrings, type Locale } from '../i18n'
import { nowIso } from '../lib/util/time'
import {
  loadActiveSession,
  loadPendingConflict,
  savePendingConflict,
  saveSession,
  setActiveSessionId,
  deleteSession,
} from '../services/storage/repository'

export interface PendingConflict {
  readonly record: AttendanceRecord;
  readonly conflicts: readonly AttendanceRecord[];
}

export type ScanFeedback =
  | { readonly kind: 'added'; readonly record: AttendanceRecord }
  | { readonly kind: 'duplicate'; readonly record: AttendanceRecord }
  | { readonly kind: 'device-conflict' }
  | { readonly kind: 'invalid'; readonly message: string };

export type ManualAddResult =
  | { readonly kind: 'added'; readonly record: AttendanceRecord }
  | { readonly kind: 'duplicate' }
  | { readonly kind: 'device-conflict' };

export interface SessionController {
  readonly session: AttendanceSession | null;
  readonly status: 'loading' | 'ready';
  readonly stats: SessionStats;
  readonly pendingConflict: PendingConflict | null;
  readonly sharedDevices: ReadonlySet<string>;
  readonly start: (sectionName: string, rosterId?: string) => void;
  readonly handleScan: (payload: AttendanceQrPayload) => ScanFeedback;
  readonly addManualStudent: (draft: {
    fullName: string;
    studentId: string;
    academicYear: AcademicYear;
  }) => ManualAddResult;
  readonly acceptPendingConflict: () => void;
  readonly dismissPendingConflict: () => void;
  readonly updateRecord: (recordId: string, patch: { fullName?: string; studentId?: string; academicYear?: string }) => EditResult;
  readonly removeRecord: (recordId: string) => void;
  readonly setNote: (recordId: string, note: string) => void;
  readonly discardSession: () => void;
}

const EMPTY_STATS: SessionStats = {
  total: 0,
  deviceAlerts: 0,
  flaggedRecords: 0,
  duplicateAttempts: 0,
  firstScanAt: null,
  lastScanAt: null,
};

export function useAttendanceSession(locale: Locale = 'en'): SessionController {
  const [session, setSession] = useState<AttendanceSession | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [pendingConflict, setPendingConflict] = useState<PendingConflict | null>(null);

  const sessionRef = useRef<AttendanceSession | null>(null);
  sessionRef.current = session;
  /** Set once the user mutates state, so a late load cannot overwrite it. */
  const interactedRef = useRef(false);

  useEffect(() => {
    let active = true;
    void loadActiveSession()
      .then(async (stored) => {
        if (!active) return;
        if (!interactedRef.current) {
          setSession(stored ?? null);
          if (stored !== undefined) {
            // Restore an undecided same-device conflict from before the reload,
            // only when it belongs to the session that just loaded.
            const pending = await loadPendingConflict().catch(() => undefined);
            if (
              active &&
              !interactedRef.current &&
              pending?.sessionId === stored.id
            ) {
              setPendingConflict({ record: pending.record, conflicts: pending.conflicts });
            }
          }
        }
        setStatus('ready');
      })
      .catch(() => {
        // A failed load must not strand the UI on 'loading' forever.
        if (active) setStatus('ready');
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist on every mutation. Writes are small (one session object) and this
  // removes any window in which a reload loses an accepted scan.
  const commit = useCallback((next: AttendanceSession) => {
    interactedRef.current = true;
    sessionRef.current = next;
    setSession(next);
    void saveSession(next).catch(() => undefined);
  }, []);

  const start = useCallback(
    (sectionName: string, rosterId?: string) => {
      const next = createSession({
        sectionName: normalizeSectionName(sectionName),
        ...(rosterId !== undefined ? { rosterId } : {}),
      });
      commit(next);
      setStatus('ready');
      setPendingConflict(null);
      void savePendingConflict(null).catch(() => undefined);
      void setActiveSessionId(next.id).catch(() => undefined);
    },
    [commit],
  );

  const addManualStudent = useCallback<SessionController['addManualStudent']>(
    (draft) => {
      const current = sessionRef.current;
      if (current === null) return { kind: 'duplicate' };

      const evaluation = evaluateManualAdd(current, {
        fullName: normalizeName(draft.fullName),
        studentId: normalizeStudentId(draft.studentId),
        academicYear: draft.academicYear,
      });

      switch (evaluation.kind) {
        case 'duplicate':
          return { kind: 'duplicate' };
        case 'device-conflict': {
          // The engine never produces this for manual adds today; keep the
          // pending flow intact if that ever changes.
          setPendingConflict({ record: evaluation.record, conflicts: evaluation.conflicts });
          void savePendingConflict({
            sessionId: current.id,
            record: evaluation.record,
            conflicts: evaluation.conflicts,
          }).catch(() => undefined);
          return { kind: 'device-conflict' };
        }
        case 'accepted': {
          commit(appendRecord(current, evaluation.record));
          return { kind: 'added', record: evaluation.record };
        }
      }
    },
    [commit],
  );

  const handleScan = useCallback(
    (payload: AttendanceQrPayload): ScanFeedback => {
      const current = sessionRef.current;
      if (current === null) {
        return { kind: 'invalid', message: getStrings(locale).startSessionFirst };
      }

      const evaluation = evaluateScan(current, payload);

      switch (evaluation.kind) {
        case 'duplicate': {
          commit({ ...current, duplicateAttempts: current.duplicateAttempts + 1, updatedAt: nowIso() });
          return { kind: 'duplicate', record: evaluation.existing };
        }
        case 'device-conflict': {
          setPendingConflict({ record: evaluation.record, conflicts: evaluation.conflicts });
          void savePendingConflict({
            sessionId: current.id,
            record: evaluation.record,
            conflicts: evaluation.conflicts,
          }).catch(() => undefined);
          return { kind: 'device-conflict' };
        }
        case 'accepted': {
          commit(appendRecord(current, evaluation.record));
          return { kind: 'added', record: evaluation.record };
        }
      }
    },
    [commit, locale],
  );

  const acceptPendingConflict = useCallback(() => {
    const current = sessionRef.current;
    if (current === null || pendingConflict === null) return;
    commit(appendConflictingRecord(current, pendingConflict.record));
    setPendingConflict(null);
    void savePendingConflict(null).catch(() => undefined);
  }, [commit, pendingConflict]);

  const dismissPendingConflict = useCallback(() => {
    setPendingConflict(null);
    void savePendingConflict(null).catch(() => undefined);
  }, []);

  const updateRecord = useCallback(
    (
      recordId: string,
      patch: { fullName?: string; studentId?: string; academicYear?: string },
    ): EditResult => {
      const current = sessionRef.current;
      if (current === null) {
        return { ok: false, field: 'record', message: getStrings(locale).noSessionOpen };
      }
      const outcome = editRecordInSession(current, recordId, patch, undefined, locale);
      if (outcome.result.ok) commit(outcome.session);
      return outcome.result;
    },
    [commit, locale],
  );

  const removeRecord = useCallback(
    (recordId: string) => {
      const current = sessionRef.current;
      if (current === null) return;
      commit({ ...current, records: current.records.filter((r) => r.id !== recordId), updatedAt: nowIso() });
    },
    [commit],
  );

  const setNote = useCallback(
    (recordId: string, note: string) => {
      const current = sessionRef.current;
      if (current === null) return;
      const next = setRecordNote(current, recordId, note);
      if (next !== null) commit(next);
    },
    [commit],
  );

  const discardSession = useCallback(() => {
    interactedRef.current = true;
    const current = sessionRef.current;
    if (current !== null) void deleteSession(current.id).catch(() => undefined);
    sessionRef.current = null;
    setSession(null);
    setPendingConflict(null);
    void savePendingConflict(null).catch(() => undefined);
    void setActiveSessionId(null).catch(() => undefined);
  }, []);

  const stats = useMemo(() => (session === null ? EMPTY_STATS : computeSessionStats(session)), [session]);
  const sharedDevices = useMemo(
    () => (session === null ? new Set<string>() : sharedDeviceIds(session)),
    [session],
  );

  return {
    session,
    status,
    stats,
    pendingConflict,
    sharedDevices,
    start,
    handleScan,
    addManualStudent,
    acceptPendingConflict,
    dismissPendingConflict,
    updateRecord,
    removeRecord,
    setNote,
    discardSession,
  };
}
