/**
 * CSV roster import.
 *
 * Parses a spreadsheet exported as CSV into validated roster students.
 * Headerless files are accepted positionally (`name,id,year`); files with a
 * header must recognise all three fields — a partially recognised header is
 * almost certainly the wrong file, so it is rejected outright instead of
 * silently guessing at columns.
 *
 * Rows that fail validation are skipped and reported with their 1-based
 * physical line number so the importer UI can point at the exact line.
 */

import { isAcademicYear } from '../../types/student';
import {
  normalizeAcademicYear,
  normalizeName,
  normalizeStudentId,
  validateFullName,
  type NormalizedStudent,
} from '../../lib/validation/student';

export type CsvIssueCode =
  | 'missing-name'
  | 'bad-student-id'
  | 'bad-academic-year'
  | 'duplicate-student-id'
  | 'wrong-column-count'
  | 'unrecognized-header';

export interface CsvImportIssue {
  readonly line: number;
  readonly code: CsvIssueCode;
}

export interface CsvImportResult {
  readonly students: readonly NormalizedStudent[];
  readonly issues: readonly CsvImportIssue[];
}

/** Hard cap so a pasted spreadsheet cannot sink the tab. */
const MAX_STUDENTS = 5000;

const NAME_HEADERS = new Set([
  'name',
  'full name',
  'student name',
  'الاسم',
  'الاسم بالكامل',
  'اسم الطالب',
]);

const ID_HEADERS = new Set([
  'student id',
  'id',
  'code',
  'university id',
  'الرقم الجامعي',
  'الرقم',
  'الكود',
]);

const YEAR_HEADERS = new Set([
  'academic year',
  'year',
  'السنة',
  'السنة الدراسية',
  'الفرقة',
  'السنة الجامعية',
]);

interface CsvRecord {
  readonly cells: readonly string[];
  /** 1-based physical line where the record starts. */
  readonly line: number;
}

/**
 * Scan CSV text into records, honouring double-quoted fields: commas and
 * newlines inside quotes are literal, and `""` inside a quoted field is an
 * escaped quote. Physical line numbers are tracked through quoted newlines
 * so issues after a multi-line field still point at the right line.
 */
function scanCsv(text: string): CsvRecord[] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records: CsvRecord[] = [];

  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  let atFieldStart = true;
  let recordStarted = false;
  let line = 1;
  let recordLine = 1;

  const pushField = (): void => {
    row.push(field);
    field = '';
  };
  const pushRecord = (): void => {
    pushField();
    records.push({ cells: row, line: recordLine });
    row = [];
  };

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i] ?? '';

    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else if (char === '\r') {
        field += char;
        if (source[i + 1] === '\n') {
          field += '\n';
          i += 1;
        }
        line += 1;
      } else {
        field += char;
        if (char === '\n') line += 1;
      }
      continue;
    }

    if (char === '"' && atFieldStart) {
      inQuotes = true;
      atFieldStart = false;
      recordStarted = true;
    } else if (char === ',') {
      pushField();
      atFieldStart = true;
      recordStarted = true;
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      pushRecord();
      line += 1;
      recordLine = line;
      atFieldStart = true;
      recordStarted = false;
    } else {
      field += char;
      atFieldStart = false;
      recordStarted = true;
    }
  }

  // An unterminated quote at EOF is accepted leniently: the field is
  // whatever was scanned up to the end of the file.
  if (recordStarted || row.length > 0 || field !== '') pushRecord();

  return records;
}

function isFullyEmpty(record: CsvRecord): boolean {
  return record.cells.every((cell) => cell.trim() === '');
}

/** Fold Arabic-Indic digits (٠-٩, and extended ۰-۹) to ASCII. */
function foldDigits(value: string): string {
  return normalizeAcademicYear(value);
}

/** Numeric identity of a student ID: leading zeros never distinguish. */
function numericIdKey(studentId: string): string {
  const stripped = studentId.replace(/^0+/, '');
  return stripped === '' ? '0' : stripped;
}

interface ColumnMapping {
  readonly nameIndex: number;
  readonly idIndex: number;
  readonly yearIndex: number;
  readonly expectedColumns: number;
}

export function parseRosterCsv(text: string): CsvImportResult {
  const records = scanCsv(text);
  const firstIndex = records.findIndex((record) => !isFullyEmpty(record));
  if (firstIndex === -1) return { students: [], issues: [] };

  const first = records[firstIndex];
  if (first === undefined) return { students: [], issues: [] };
  const headerCells = first.cells.map((cell) => cell.trim().toLowerCase());

  let nameIndex = -1;
  let idIndex = -1;
  let yearIndex = -1;
  headerCells.forEach((cell, index) => {
    if (nameIndex === -1 && NAME_HEADERS.has(cell)) nameIndex = index;
    if (idIndex === -1 && ID_HEADERS.has(cell)) idIndex = index;
    if (yearIndex === -1 && YEAR_HEADERS.has(cell)) yearIndex = index;
  });

  const recognized = [nameIndex, idIndex, yearIndex].filter((index) => index !== -1).length;

  // Some-but-not-all recognised: refuse rather than guess which column is
  // which. Nothing is imported, and the single issue points at the header.
  if (recognized > 0 && recognized < 3) {
    return { students: [], issues: [{ line: first.line, code: 'unrecognized-header' }] };
  }

  const hasHeader = recognized === 3;
  const mapping: ColumnMapping = hasHeader
    ? {
        nameIndex,
        idIndex,
        yearIndex,
        expectedColumns: first.cells.length,
      }
    : { nameIndex: 0, idIndex: 1, yearIndex: 2, expectedColumns: 3 };

  const dataRecords = hasHeader ? records.slice(firstIndex + 1) : records.slice(firstIndex);

  const students: NormalizedStudent[] = [];
  const issues: CsvImportIssue[] = [];
  const seenNumericIds = new Set<string>();

  for (const record of dataRecords) {
    if (students.length >= MAX_STUDENTS) break;
    if (isFullyEmpty(record)) continue;

    if (record.cells.length !== mapping.expectedColumns) {
      issues.push({ line: record.line, code: 'wrong-column-count' });
      continue;
    }

    const name = normalizeName(record.cells[mapping.nameIndex] ?? '');
    if (validateFullName(name) !== null) {
      issues.push({ line: record.line, code: 'missing-name' });
      continue;
    }

    const studentId = normalizeStudentId(foldDigits(record.cells[mapping.idIndex] ?? ''));
    if (!/^[0-9]+$/.test(studentId)) {
      issues.push({ line: record.line, code: 'bad-student-id' });
      continue;
    }

    // Duplicate check precedes the length check so that "001" followed by
    // "1" is reported as the duplicate it numerically is, while a lone
    // one-digit ID still fails below as a bad ID. Only accepted students
    // enter the seen set, so a rejected row never blocks a later valid one.
    const numericKey = numericIdKey(studentId);
    if (seenNumericIds.has(numericKey)) {
      issues.push({ line: record.line, code: 'duplicate-student-id' });
      continue;
    }

    if (studentId.length < 2 || studentId.length > 20) {
      issues.push({ line: record.line, code: 'bad-student-id' });
      continue;
    }

    const year = foldDigits(record.cells[mapping.yearIndex] ?? '');
    if (!isAcademicYear(year)) {
      issues.push({ line: record.line, code: 'bad-academic-year' });
      continue;
    }

    seenNumericIds.add(numericKey);
    students.push({
      fullName: name,
      studentId,
      academicYear: year,
    });
  }

  return { students, issues };
}
