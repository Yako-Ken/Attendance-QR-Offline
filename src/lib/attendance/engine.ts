/**
 * Attendance engine — pure domain logic, no React, no storage, no DOM.
 *
 * Every decision the teaching assistant workflow makes lives here so it can be
 * unit tested exhaustively:
 *
 *   - accept a new student,
 *   - reject a Student ID already present (existing record untouched),
 *   - detect the same Device ID across different students,
 *   - apply a TA decision without ever silently mutating the session,
 *   - edit records with conflict detection,
 *   - derive operational statistics.
 */

import type {
  AttendanceRecord,
  AttendanceSession,
  EditResult,
  RecordPatch,
  RosterStudent,
  ScanEvaluation,
  SessionStats,
} from '../../types/attendance';
import type { AttendanceQrPayload } from '../../types/qr';
import type { Locale } from '../../i18n';
import { isAcademicYear, type AcademicYear } from '../../types/student';
import { nowIso } from '../util/time';
import { randomUuid } from '../util/uuid';
import {
  normalizeName,
  normalizeStudentId,
  validateAcademicYear,
  validateFullName,
  validateStudentId,
} from '../validation/student';

/* -------------------------------------------------------------------------- */
/* Factories                                                                   */
/* -------------------------------------------------------------------------- */

export interface CreateSessionInput {
  readonly id?: string;
  readonly sectionName: string;
  readonly now?: string;
  readonly rosterId?: string;
}

export function createSession(input: CreateSessionInput): AttendanceSession {
  const stamp = input.now ?? nowIso();
  return {
    id: input.id ?? randomUuid(),
    sectionName: input.sectionName,
    createdAt: stamp,
    updatedAt: stamp,
    duplicateAttempts: 0,
    records: [],
    ...(input.rosterId !== undefined ? { rosterId: input.rosterId } : {}),
  };
}

export function createRecord(
  payload: AttendanceQrPayload,
  meta: { id?: string; scannedAt?: string } = {},
): AttendanceRecord {
  return {
    id: meta.id ?? randomUuid(),
    fullName: payload.name,
    studentId: payload.studentId,
    academicYear: payload.academicYear,
    deviceId: payload.deviceId,
    scannedAt: meta.scannedAt ?? nowIso(),
    duplicateDeviceFlag: false,
    note: '',
    source: 'scan',
  };
}

function stripLeadingZeros(value: string): string {
  const stripped = value.replace(/^0+/, '');
  return stripped === '' ? '0' : stripped;
}

/** Compare student IDs numerically (leading zeros ignored) after normalisation. */
export function sameStudentId(a: string, b: string): boolean {
  return stripLeadingZeros(normalizeStudentId(a)) === stripLeadingZeros(normalizeStudentId(b));
}

export function createManualRecord(
  student: { fullName: string; studentId: string; academicYear: AcademicYear },
  meta: { id?: string; scannedAt?: string } = {},
): AttendanceRecord {
  return {
    id: meta.id ?? randomUuid(),
    fullName: student.fullName,
    studentId: student.studentId,
    academicYear: student.academicYear,
    deviceId: '',
    scannedAt: meta.scannedAt ?? nowIso(),
    duplicateDeviceFlag: false,
    note: '',
    source: 'manual',
  };
}

export function evaluateManualAdd(
  session: AttendanceSession,
  student: { fullName: string; studentId: string; academicYear: AcademicYear },
  meta: { id?: string; scannedAt?: string } = {},
): ScanEvaluation {
  const existing = session.records.find((record) => sameStudentId(record.studentId, student.studentId));
  if (existing !== undefined) {
    return { kind: 'duplicate', existing };
  }
  return { kind: 'accepted', record: createManualRecord(student, meta) };
}

export function deriveAbsent(
  students: readonly RosterStudent[],
  records: readonly AttendanceRecord[],
): RosterStudent[] {
  return students.filter(
    (student) => !records.some((record) => sameStudentId(record.studentId, student.studentId)),
  );
}

/* -------------------------------------------------------------------------- */
/* Scanning                                                                    */
/* -------------------------------------------------------------------------- */

/** Student IDs are compared as strings; leading zeros are significant. */
export function findByStudentId(
  session: AttendanceSession,
  studentId: string,
): AttendanceRecord | undefined {
  const target = normalizeStudentId(studentId);
  return session.records.find((record) => record.studentId === target);
}

/** Every other student already recorded from the same Device ID. */
export function findByDeviceId(
  session: AttendanceSession,
  deviceId: string,
): AttendanceRecord[] {
  if (deviceId === '') return [];
  const target = deviceId.toLowerCase();
  return session.records.filter((record) => record.deviceId.toLowerCase() === target);
}

/**
 * Classify a scanned QR against the session without mutating anything.
 *
 * The caller decides what to do with a `device-conflict`: nothing is written
 * until the teaching assistant chooses to accept it.
 */
export function evaluateScan(
  session: AttendanceSession,
  payload: AttendanceQrPayload,
  meta: { id?: string; scannedAt?: string } = {},
): ScanEvaluation {
  const existing = findByStudentId(session, payload.studentId);
  if (existing !== undefined) {
    return { kind: 'duplicate', existing };
  }

  const record = createRecord(payload, meta);
  const conflicts = findByDeviceId(session, payload.deviceId);

  if (conflicts.length > 0) {
    return { kind: 'device-conflict', record, conflicts };
  }

  return { kind: 'accepted', record };
}

/** Immutable insert. */
export function appendRecord(
  session: AttendanceSession,
  record: AttendanceRecord,
): AttendanceSession {
  return {
    ...session,
    records: [...session.records, record],
    updatedAt: record.scannedAt,
  };
}

/** Insert a record that the TA has explicitly accepted despite a device conflict. */
export function appendConflictingRecord(
  session: AttendanceSession,
  record: AttendanceRecord,
): AttendanceSession {
  return appendRecord(session, { ...record, duplicateDeviceFlag: true });
}

export function countDuplicateAttempt(session: AttendanceSession): AttendanceSession {
  return {
    ...session,
    duplicateAttempts: session.duplicateAttempts + 1,
    updatedAt: nowIso(),
  };
}

/* -------------------------------------------------------------------------- */
/* Editing                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Validate and normalise a patch to one record. Validation is identical to the
 * student form so a TA cannot introduce data a student could not have entered.
 *
 * A Student ID that collides with another record in the same session is
 * refused rather than silently creating a duplicate.
 *
 * Pure: returns the would-be record, never mutates.
 */
export function editRecord(
  session: AttendanceSession,
  recordId: string,
  patch: RecordPatch,
  locale: Locale = 'en',
): EditResult {
  const current = session.records.find((record) => record.id === recordId);
  if (current === undefined) {
    return {
      ok: false,
      field: 'record',
      message: locale === 'ar' ? 'هذا السجل لم يعد موجودًا.' : 'That attendance record no longer exists.',
    };
  }

  const nextFullName =
    patch.fullName === undefined ? current.fullName : normalizeName(patch.fullName);
  const nextStudentId =
    patch.studentId === undefined ? current.studentId : normalizeStudentId(patch.studentId);
  const nextYear =
    patch.academicYear === undefined ? current.academicYear : patch.academicYear.trim();

  const nameError = validateFullName(nextFullName, locale);
  if (nameError !== null) return { ok: false, field: 'fullName', message: nameError };

  const idError = validateStudentId(nextStudentId, locale);
  if (idError !== null) return { ok: false, field: 'studentId', message: idError };

  const yearError = validateAcademicYear(nextYear, locale);
  if (yearError !== null || !isAcademicYear(nextYear)) {
    return {
      ok: false,
      field: 'academicYear',
      message: yearError ?? (locale === 'ar' ? 'فرقة دراسية غير صالحة.' : 'Invalid academic year.'),
    };
  }

  const clash = session.records.find(
    (record) => record.id !== recordId && record.studentId === nextStudentId,
  );
  if (clash !== undefined) {
    return {
      ok: false,
      field: 'studentId',
      message:
        locale === 'ar'
          ? `${nextStudentId} مسجّل بالفعل لـ ${clash.fullName}.`
          : `${nextStudentId} is already recorded for ${clash.fullName}.`,
    };
  }

  return {
    ok: true,
    record: {
      ...current,
      fullName: nextFullName,
      studentId: nextStudentId,
      academicYear: nextYear,
      note: patch.note === undefined ? current.note : normalizeNote(patch.note),
    },
  };
}

/**
 * Validate a patch and, if it is valid, return the new session.
 *
 * On failure the untouched session is returned alongside the failure result,
 * so callers can surface the real field and message instead of guessing why
 * the edit was refused. The UI applies the new session only on success, so an
 * invalid edit can never partially write.
 */
export function editRecordInSession(
  session: AttendanceSession,
  recordId: string,
  patch: RecordPatch,
  now: string = nowIso(),
  locale: Locale = 'en',
): { session: AttendanceSession; result: EditResult } {
  const result = editRecord(session, recordId, patch, locale);
  if (!result.ok) return { session, result };

  const records = session.records.map((record) =>
    record.id === recordId ? result.record : record,
  );
  return { session: { ...session, records, updatedAt: now }, result };
}

export function removeRecord(session: AttendanceSession, recordId: string): AttendanceSession {
  const records = session.records.filter((record) => record.id !== recordId);
  if (records.length === session.records.length) return session;
  return { ...session, records, updatedAt: nowIso() };
}

/* -------------------------------------------------------------------------- */
/* Notes                                                                      */
/* -------------------------------------------------------------------------- */

/** Notes are deliberately short and free of control characters. */
export const NOTE_MAX = 200;

export function normalizeNote(input: string): string {
  let out = '';
  for (const char of input.normalize('NFC')) {
    const code = char.codePointAt(0);
    if (code === undefined) continue;
    if (code < 0x20 && code !== 0x09) continue;
    out += char;
  }
  return out.replace(/\s+/gu, ' ').trim().slice(0, NOTE_MAX);
}

/**
 * Write or clear a note on one record. Notes are never validated against the
 * rest of the session, because they carry no identifying structure.
 */
export function setRecordNote(
  session: AttendanceSession,
  recordId: string,
  note: string,
  now: string = nowIso(),
): AttendanceSession | null {
  const index = session.records.findIndex((record) => record.id === recordId);
  if (index === -1) return null;
  const existing = session.records[index];
  if (existing === undefined) return null;

  const records = [...session.records];
  records[index] = { ...existing, note: normalizeNote(note) };
  return { ...session, records, updatedAt: now };
}

/* -------------------------------------------------------------------------- */
/* Statistics                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Device IDs currently shared by more than one student.
 *
 * Derived at read time rather than trusted from a stored flag, so corrections
 * made during review are reflected immediately.
 */
export function sharedDeviceIds(session: AttendanceSession): Set<string> {
  const byDevice = new Map<string, Set<string>>();
  for (const record of session.records) {
    if (record.source === 'manual' || record.deviceId === '') continue;
    const key = record.deviceId.toLowerCase();
    const students = byDevice.get(key) ?? new Set<string>();
    students.add(record.studentId);
    byDevice.set(key, students);
  }
  const shared = new Set<string>();
  for (const [deviceId, students] of byDevice) {
    if (students.size > 1) shared.add(deviceId);
  }
  return shared;
}

export function isRecordFlagged(record: AttendanceRecord, shared: ReadonlySet<string>): boolean {
  return record.duplicateDeviceFlag || shared.has(record.deviceId.toLowerCase());
}

export function computeSessionStats(session: AttendanceSession): SessionStats {
  const shared = sharedDeviceIds(session);
  const timestamps = session.records.map((record) => record.scannedAt).sort();

  return {
    total: session.records.length,
    deviceAlerts: shared.size,
    flaggedRecords: session.records.filter((record) => isRecordFlagged(record, shared)).length,
    duplicateAttempts: session.duplicateAttempts,
    firstScanAt: timestamps[0] ?? null,
    lastScanAt: timestamps[timestamps.length - 1] ?? null,
  };
}