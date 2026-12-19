/**
 * Roster import (setup stage).
 *
 * The TA imports the class CSV once; the roster is stored on this device and
 * attached to the next session started from here. Self-contained: importing
 * and clearing live in this panel, the parent only holds the loaded roster.
 */

import { useRef, useState, type ChangeEvent } from 'react'
import type { Roster } from '../../types/attendance'
import { parseRosterCsv } from '../../services/roster/importCsv'

type RosterCsvIssue = ReturnType<typeof parseRosterCsv>['issues'][number];
import { clearRoster, saveRoster } from '../../services/storage/repository'
import { randomUuid } from '../../lib/util/uuid'
import { formatDateTime, nowIso } from '../../lib/util/time'
import { Notice } from '../ui/primitives'
import { Icon } from '../ui/Icon'
import type { Strings } from '../../i18n'

export interface RosterPanelProps {
  readonly t: Strings;
  readonly roster: Roster | null;
  readonly onRosterChange: (roster: Roster | null) => void;
}

export function RosterPanel({ t, roster, onRosterChange }: RosterPanelProps) {
  const [issues, setIssues] = useState<readonly RosterCsvIssue[] | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const issueMessage = (code: string): string => {
    switch (code) {
      case 'missing-name':
        return t.rosterIssueMissingName;
      case 'bad-student-id':
        return t.rosterIssueBadId;
      case 'bad-academic-year':
        return t.rosterIssueBadYear;
      case 'duplicate-student-id':
        return t.rosterIssueDuplicateId;
      case 'wrong-column-count':
        return t.rosterIssueWrongColumns;
      default:
        return t.rosterIssueBadHeader;
    }
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;

    setBusy(true);
    setImportError(null);
    void (async () => {
      try {
        const text = await file.text();
        const result = parseRosterCsv(text);
        setIssues(result.issues);
        if (result.students.length === 0) {
          setImportError(t.rosterEmpty);
          return;
        }
        const next: Roster = {
          id: randomUuid(),
          sourceName: file.name,
          importedAt: nowIso(),
          students: result.students,
        };
        await saveRoster(next);
        onRosterChange(next);
      } catch {
        setImportError(t.rosterImportFailed);
      } finally {
        setBusy(false);
      }
    })();
  };

  const clear = (): void => {
    void clearRoster().catch(() => undefined);
    setIssues(null);
    setImportError(null);
    onRosterChange(null);
  };

  return (
    <section className="aq-card aq-roster" aria-label={t.rosterTitle}>
      <div className="aq-card__head">
        <span className="aq-card__title">{t.rosterTitle}</span>
        {roster !== null ? (
          <span className="aq-chip aq-num">{roster.students.length}</span>
        ) : null}
      </div>

      <div className="aq-card__body aq-stack">
        {roster !== null ? (
          <>
            <div className="aq-roster__active">
              <p className="aq-text-sm">
                {t.rosterActiveSummary(
                  roster.students.length,
                  roster.sourceName,
                  formatDateTime(roster.importedAt),
                )}
              </p>
              <button
                type="button"
                className="aq-btn aq-btn--sm aq-btn--ghost"
                onClick={clear}
                disabled={busy}
              >
                <Icon name="trash" size={15} />
                {t.rosterClear}
              </button>
            </div>
            <p className="aq-text-xs aq-text-muted">{t.rosterAttached}</p>
          </>
        ) : (
          <>
            <label className="aq-btn aq-btn--primary">
              <Icon name="plus" size={16} />
              {t.rosterImport}
              <input
                ref={inputRef}
                className="aq-sr"
                type="file"
                accept=".csv,text/csv"
                disabled={busy}
                onChange={handleFile}
              />
            </label>
            <p className="aq-text-xs aq-text-muted">{t.rosterImportHint}</p>
          </>
        )}

        {importError !== null ? (
          <Notice tone="warn" icon="alert">
            {importError}
          </Notice>
        ) : null}

        {issues !== null && issues.length > 0 ? (
          <div className="aq-stack aq-stack--sm">
            <p className="aq-label">{t.rosterIssuesTitle(issues.length)}</p>
            <ul className="aq-roster-list">
              {issues.map((issue, index) => (
                <li key={`${issue.line}-${issue.code}-${index}`} className="aq-roster-list__row">
                  {t.rosterLineIssue(issue.line, issueMessage(issue.code))}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
