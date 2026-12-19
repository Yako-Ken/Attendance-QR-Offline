/**
 * Fixed export column list and forbidden tokens.
 *
 * Kept in their own module (no dependencies) so the export panel can render
 * the column chips and run its defence-in-depth check without statically
 * pulling in the workbook generator it deliberately lazy-loads.
 */

/** The only columns that appear in the exported worksheet, in order. */
export const EXPORT_COLUMNS = [
  'No.',
  'Full Name',
  'Student ID',
  'Academic Year',
  'Recorded At',
  'Note',
  'Status',
] as const;

export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

/**
 * Substrings that must never appear anywhere in the workbook. Asserted by the
 * test suite and used to build a defence-in-depth check in the generator.
 *
 * Only the internal Device ID is forbidden now: `Status` is an approved
 * export column (Present/Absent) and must not trip this check.
 */
export const FORBIDDEN_EXPORT_TOKENS = ['Device ID', 'DeviceId', 'deviceId', 'device_id'] as const;
