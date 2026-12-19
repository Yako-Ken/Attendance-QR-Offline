/** Compact mode switch for the mobile and tablet top bar. */

import { Icon } from '../ui/Icon'
import type { Strings } from '../../i18n'

export type AppMode = 'student' | 'attendance';

export interface ModeSwitchProps {
  readonly mode: AppMode;
  readonly onChange: (mode: AppMode) => void;
  readonly block?: boolean;
  readonly t: Strings;
}

export function ModeSwitch({ mode, onChange, block = false, t }: ModeSwitchProps) {
  return (
    <div
      className={`aq-modeswitch${block ? ' aq-modeswitch--block' : ''}`}
      role="tablist"
      aria-label={t.modeLabel}
    >
      <button
        type="button"
        role="tab"
        className="aq-modeswitch__opt"
        aria-selected={mode === 'student'}
        aria-current={mode === 'student' ? 'page' : undefined}
        onClick={() => onChange('student')}
      >
        <Icon name="student" size={17} />
        {t.navStudent}
      </button>
      <button
        type="button"
        role="tab"
        className="aq-modeswitch__opt"
        aria-selected={mode === 'attendance'}
        aria-current={mode === 'attendance' ? 'page' : undefined}
        onClick={() => onChange('attendance')}
      >
        <Icon name="scan" size={17} />
        {t.navAttendance}
      </button>
    </div>
  );
}