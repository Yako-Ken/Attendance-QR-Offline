import { describe, expect, it } from 'vitest'
import { parseRosterCsv } from './importCsv'

describe('parseRosterCsv — headers', () => {
  it('parses English headers', () => {
    const result = parseRosterCsv(
      'Full Name,Student ID,Academic Year\nAhmed Mohamed Ali,001234,3\nSara Ibrahim,987654,2',
    );

    expect(result.issues).toEqual([]);
    expect(result.students).toEqual([
      { fullName: 'Ahmed Mohamed Ali', studentId: '001234', academicYear: '3' },
      { fullName: 'Sara Ibrahim', studentId: '987654', academicYear: '2' },
    ]);
  })

  it('maps columns by header index, not position', () => {
    const result = parseRosterCsv(
      'Student ID,Academic Year,Full Name\n001234,3,Ahmed Mohamed Ali',
    );

    expect(result.issues).toEqual([]);
    expect(result.students).toEqual([
      { fullName: 'Ahmed Mohamed Ali', studentId: '001234', academicYear: '3' },
    ]);
  })

  it('matches headers case-insensitively and trims whitespace', () => {
    const result = parseRosterCsv(' name , STUDENT ID , Year \nAhmed Ali,1234,1');

    expect(result.issues).toEqual([]);
    expect(result.students).toEqual([
      { fullName: 'Ahmed Ali', studentId: '1234', academicYear: '1' },
    ]);
  })

  it('parses Arabic headers in any order', () => {
    const result = parseRosterCsv(
      'الرقم الجامعي,الاسم بالكامل,السنة الدراسية\n001234,أحمد محمد علي,3\n000042,سارة إبراهيم,1',
    );

    expect(result.issues).toEqual([]);
    expect(result.students).toEqual([
      { fullName: 'أحمد محمد علي', studentId: '001234', academicYear: '3' },
      { fullName: 'سارة إبراهيم', studentId: '000042', academicYear: '1' },
    ]);
  })

  it('rejects a partially recognised header', () => {
    const result = parseRosterCsv('Name,Student ID\nAhmed Ali,001234');

    expect(result.students).toEqual([]);
    expect(result.issues).toEqual([{ line: 1, code: 'unrecognized-header' }]);
  })

  it('reports the header line for a partial header after blank lines', () => {
    const result = parseRosterCsv('\n\nName,Student ID\nAhmed Ali,001234');

    expect(result.students).toEqual([]);
    expect(result.issues).toEqual([{ line: 3, code: 'unrecognized-header' }]);
  })
})

describe('parseRosterCsv — headerless positional fallback', () => {
  it('treats a first row with no recognised headers as [name, id, year] data', () => {
    const result = parseRosterCsv('Ahmed Mohamed Ali,001234,3\nSara Ibrahim,987654,2');

    expect(result.issues).toEqual([]);
    expect(result.students).toEqual([
      { fullName: 'Ahmed Mohamed Ali', studentId: '001234', academicYear: '3' },
      { fullName: 'Sara Ibrahim', studentId: '987654', academicYear: '2' },
    ]);
  })

  it('returns nothing for empty input', () => {
    expect(parseRosterCsv('')).toEqual({ students: [], issues: [] });
    expect(parseRosterCsv('\n\n')).toEqual({ students: [], issues: [] });
  })
})

describe('parseRosterCsv — CSV scanning', () => {
  it('strips a BOM', () => {
    const result = parseRosterCsv('\uFEFFName,Student ID,Academic Year\nAhmed Ali,1234,1');

    expect(result.issues).toEqual([]);
    expect(result.students).toEqual([
      { fullName: 'Ahmed Ali', studentId: '1234', academicYear: '1' },
    ]);
  })

  it('handles quoted commas inside fields', () => {
    const result = parseRosterCsv('Name,Student ID,Academic Year\n"Ali, Mohamed",001234,3');

    expect(result.issues).toEqual([]);
    expect(result.students).toEqual([
      { fullName: 'Ali, Mohamed', studentId: '001234', academicYear: '3' },
    ]);
  })

  it('handles doubled quotes inside quoted fields', () => {
    const result = parseRosterCsv('Name,Student ID,Academic Year\n"Ali ""The Pro"" Mohamed",001234,3');

    expect(result.issues).toEqual([]);
    expect(result.students[0]?.fullName).toBe('Ali "The Pro" Mohamed');
  })

  it('handles CRLF line endings', () => {
    const result = parseRosterCsv('Name,Student ID,Academic Year\r\nAhmed Ali,1234,1\r\n');

    expect(result.issues).toEqual([]);
    expect(result.students).toHaveLength(1);
  })

  it('keeps line numbers correct after a quoted newline', () => {
    const csv = [
      'Name,Student ID,Academic Year',
      '"Ali',
      'Mohamed",001234,3',
      'Bad Id,12A,1',
    ].join('\n');
    const result = parseRosterCsv(csv);

    // The multi-line quoted name collapses to one name on line 2; the bad
    // row physically starts on line 4.
    expect(result.students).toEqual([
      { fullName: 'Ali Mohamed', studentId: '001234', academicYear: '3' },
    ]);
    expect(result.issues).toEqual([{ line: 4, code: 'bad-student-id' }]);
  })

  it('skips fully empty rows without issues', () => {
    const result = parseRosterCsv('Name,Student ID,Academic Year\n\nAhmed Ali,1234,1\n,\n');

    expect(result.issues).toEqual([]);
    expect(result.students).toHaveLength(1);
  })
})

describe('parseRosterCsv — Arabic-Indic digits', () => {
  it('folds Arabic-Indic digits in the student ID and the year', () => {
    const result = parseRosterCsv('Name,Student ID,Academic Year\nأحمد علي,١٢٣٤,٣');

    expect(result.issues).toEqual([]);
    expect(result.students).toEqual([
      { fullName: 'أحمد علي', studentId: '1234', academicYear: '3' },
    ]);
  })
})

describe('parseRosterCsv — duplicates', () => {
  it('rejects duplicate numeric IDs, ignoring leading zeros (001 vs 1)', () => {
    const result = parseRosterCsv(
      'Name,Student ID,Academic Year\nAhmed Ali,001,1\nSara Ibrahim,1,2',
    );

    expect(result.students).toEqual([
      { fullName: 'Ahmed Ali', studentId: '001', academicYear: '1' },
    ]);
    expect(result.issues).toEqual([{ line: 3, code: 'duplicate-student-id' }]);
  })

  it('rejects duplicate numeric IDs with different padding (042 vs 0042)', () => {
    const result = parseRosterCsv(
      'Ahmed Ali,042,1\nSara Ibrahim,0042,2\nOmar Khalil,43,3',
    );

    expect(result.students.map((s) => s.studentId)).toEqual(['042', '43']);
    expect(result.issues).toEqual([{ line: 2, code: 'duplicate-student-id' }]);
  })

  it('does not let a rejected row block a later valid ID', () => {
    const result = parseRosterCsv('Name,Student ID,Academic Year\nBad Year,1234,9\nGood One,1234,2');

    expect(result.students).toEqual([
      { fullName: 'Good One', studentId: '1234', academicYear: '2' },
    ]);
    expect(result.issues).toEqual([{ line: 2, code: 'bad-academic-year' }]);
  })
})

describe('parseRosterCsv — bad rows carry line numbers', () => {
  it('reports each failure kind at its physical line', () => {
    const csv = [
      'Name,Student ID,Academic Year', // line 1
      'Valid One,001,1', // line 2 — ok
      ',002,1', // line 3 — missing-name
      'Bad Id,12A,1', // line 4 — bad-student-id
      'Bad Year,003,9', // line 5 — bad-academic-year
      'Too Few,004', // line 6 — wrong-column-count
      'Too Many,005,1,extra', // line 7 — wrong-column-count
      'Duplicate,0001,2', // line 8 — duplicate of 001
      '', // line 9 — skipped
      'Last One,006,7', // line 10 — ok
    ].join('\n');
    const result = parseRosterCsv(csv);

    expect(result.students).toEqual([
      { fullName: 'Valid One', studentId: '001', academicYear: '1' },
      { fullName: 'Last One', studentId: '006', academicYear: '7' },
    ]);
    expect(result.issues).toEqual([
      { line: 3, code: 'missing-name' },
      { line: 4, code: 'bad-student-id' },
      { line: 5, code: 'bad-academic-year' },
      { line: 6, code: 'wrong-column-count' },
      { line: 7, code: 'wrong-column-count' },
      { line: 8, code: 'duplicate-student-id' },
    ]);
  })

  it('treats a one-digit ID as a bad student ID', () => {
    const result = parseRosterCsv('Name,Student ID,Academic Year\nAhmed Ali,7,1');

    expect(result.students).toEqual([]);
    expect(result.issues).toEqual([{ line: 2, code: 'bad-student-id' }]);
  })

  it('treats a name without any letter as missing-name', () => {
    const result = parseRosterCsv('Name,Student ID,Academic Year\n12345,1234,1');

    expect(result.students).toEqual([]);
    expect(result.issues).toEqual([{ line: 2, code: 'missing-name' }]);
  })

  it('applies wrong-column-count against the positional width when headerless', () => {
    const result = parseRosterCsv('Ahmed Ali,1234\nSara Ibrahim,5678,2');

    expect(result.students).toEqual([
      { fullName: 'Sara Ibrahim', studentId: '5678', academicYear: '2' },
    ]);
    expect(result.issues).toEqual([{ line: 1, code: 'wrong-column-count' }]);
  })
})

describe('parseRosterCsv — cap', () => {
  it('stops at 5000 students without issue spam', () => {
    const lines = ['Name,Student ID,Academic Year'];
    for (let i = 0; i < 5010; i += 1) {
      lines.push(`Student Number ${i},${100000 + i},1`);
    }
    const result = parseRosterCsv(lines.join('\n'));

    expect(result.students).toHaveLength(5000);
    expect(result.issues).toEqual([]);
  })
})
