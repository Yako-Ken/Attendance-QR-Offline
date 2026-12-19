/**
 * Application shell: mode navigation, offline and secure-context banners,
 * settings, toasts, and routing between the two workflows.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ThemePreference, Toast } from '../../types/app'
import { useAppSettings, useToasts } from '../../state/useAppSettings'
import { BREAKPOINTS, useMediaQuery } from '../../state/useMediaQuery'
import { ModeSwitch, type AppMode } from './ModeSwitch'
import { StudentMode } from '../student/StudentMode'
import { AttendanceMode, type AttendanceStage } from '../attendance/AttendanceMode'
import { Dialog, ToastList } from '../ui/primitives'
import { Icon, type IconName } from '../ui/Icon'
import { checkCameraSupport } from '../../services/scanner/support'
import { getStorageKind } from '../../services/storage/idb'
import { loadOrCreateDeviceId } from '../../services/storage/repository'
import {
  getStrings,
  LOCALES,
  localeLabel,
  type Locale,
  type Strings,
} from '../../i18n'

const STAGE_KEY = 'attendance.stage';

export function App() {
  const [mode, setMode] = useState<AppMode>('student');
  const [deviceId, setDeviceId] = useState<string>('');
  const [stage, setStage] = useState<AttendanceStage>(() => {
    if (typeof sessionStorage === 'undefined') return 'setup';
    const stored = sessionStorage.getItem(STAGE_KEY);
    return stored === 'live' || stored === 'review' ? stored : 'setup';
  });
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [memoryOnly, setMemoryOnly] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [settings, updateSettings] = useAppSettings();
  const t = getStrings(settings.locale);
  const { toasts, push, dismiss, clearAll: clearToasts } = useToasts();
  const isDesktop = useMediaQuery(BREAKPOINTS.desktopRail);

  useEffect(() => {
    let active = true;
    void loadOrCreateDeviceId().then((id) => {
      if (active) setDeviceId(id);
    });
    void getStorageKind().then((kind) => {
      if (active) setMemoryOnly(kind === 'memory');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(STAGE_KEY, stage);
  }, [stage]);

  useEffect(() => {
    const onOnline = (): void => setOnline(true);
    const onOffline = (): void => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const notify = useCallback(
    (tone: Toast['tone'], title: string, text?: string): void => {
      const entry = text === undefined ? { tone, title } : { tone, title, text };
      const durationMs = tone === 'danger' ? 5000 : tone === 'warn' ? 3000 : 2500;
      push({ ...entry, durationMs });
    },
    [push],
  );

  // Toasts carry already-rendered strings: a language switch must not leave
  // the previous language on screen, so drop them when the locale changes.
  useEffect(() => {
    clearToasts();
  }, [settings.locale, clearToasts]);

  const context = useMemo(() => {
    if (mode === 'student') {
      return { title: t.topStudentTitle, sub: t.topStudentSub };
    }
    if (stage === 'setup') return { title: t.topSetupTitle, sub: t.topSetupSub };
    if (stage === 'live') return { title: t.topLiveTitle, sub: t.topLiveSub };
    return { title: t.topReviewTitle, sub: t.topReviewSub };
  }, [mode, stage, t]);

  const navigate = useCallback(
    (next: AppMode): void => {
      clearToasts();
      setMode(next);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [clearToasts],
  );

  const cameraSupport = checkCameraSupport(settings.locale);

  return (
    <div className="aq-app">
      <a className="aq-skip" href="#aq-main">
        {t.skip}
      </a>

      <nav className="aq-rail" aria-label={t.navPrimary}>
        <div className="aq-brand">
          <span className="aq-brand__mark" aria-hidden="true">
            <Icon name="scan" size={18} />
          </span>
          <span>
            <span className="aq-brand__name">{t.appName}</span>
            <span className="aq-brand__tag">{t.appTag}</span>
          </span>
        </div>

        <div className="aq-nav" role="list">
          <NavItem
            icon="student"
            label={t.navStudent}
            hint={t.navStudentHint}
            active={mode === 'student'}
            onSelect={() => navigate('student')}
          />
          <NavItem
            icon="scan"
            label={t.navAttendance}
            hint={t.navAttendanceHint}
            active={mode === 'attendance'}
            onSelect={() => navigate('attendance')}
          />
        </div>

        <div className="aq-raildetail">
          <div className="aq-row">
            <button
              type="button"
              className="aq-iconbtn"
              onClick={() => setShowSettings(true)}
              aria-label={t.settingsAria}
            >
              <Icon name="settings" size={18} />
            </button>
            <span className="aq-text-xs aq-text-muted">
              {t.privacyNote}
            </span>
          </div>
        </div>
      </nav>

      <div className="aq-frame">
        {!isDesktop ? (
          <header className="aq-topbar">
            <div className="aq-brand">
              <span className="aq-brand__mark" aria-hidden="true">
                <Icon name="scan" size={16} />
              </span>
              <div className="aq-topbar__ctx">
                <span className="aq-topbar__title">{context.title}</span>
                <span className="aq-topbar__sub">{context.sub}</span>
              </div>
            </div>
            <button
              type="button"
              className="aq-iconbtn"
              onClick={() => setShowSettings(true)}
              aria-label={t.settingsAria}
            >
              <Icon name="settings" size={18} />
            </button>
          </header>
        ) : null}

        {!isDesktop ? (
          <div style={{ padding: 'var(--s-3) var(--s-4) 0' }}>
            <ModeSwitch mode={mode} onChange={navigate} block t={t} />
          </div>
        ) : null}

        {!online ? (
          <p className="aq-ribbon">
            <Icon name="wifiOff" size={15} />
            {t.offlineNote}
          </p>
        ) : null}

        {memoryOnly ? (
          <p className="aq-ribbon">
            <Icon name="alert" size={15} />
            {t.memoryNote}
          </p>
        ) : null}

        {mode === 'attendance' && cameraSupport.blocker !== null ? (
          <p className="aq-ribbon">
            <Icon name="lock" size={15} />
            {cameraSupport.message}
          </p>
        ) : null}

        <main className="aq-main" id="aq-main" tabIndex={-1}>
          {mode === 'student' ? (
            <StudentMode deviceId={deviceId} t={t} locale={settings.locale} />
          ) : (
            <AttendanceMode
              settings={settings}
              haptics={settings.haptics}
              onNotify={notify}
              onClearToasts={clearToasts}
              initialStage={stage}
              onStageChange={setStage}
            />
          )}
        </main>
      </div>

      <ToastList
        toasts={toasts}
        onDismiss={dismiss}
        notificationsLabel={t.notifications}
        dismissLabel={t.dismiss}
      />

      <SettingsDialog
        t={t}
        open={showSettings}
        onClose={() => setShowSettings(false)}
        locale={settings.locale}
        onLocale={(locale) => updateSettings({ locale })}
        theme={settings.theme}
        onTheme={(theme) => updateSettings({ theme })}
        haptics={settings.haptics}
        onHaptics={(haptics) => updateSettings({ haptics })}
        keepAwake={settings.keepAwake}
        onKeepAwake={(keepAwake) => updateSettings({ keepAwake })}
        notePromptOnScan={settings.notePromptOnScan}
        onNotePrompt={(notePromptOnScan) => updateSettings({ notePromptOnScan })}
        deviceId={deviceId}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Navigation                                                                 */
/* -------------------------------------------------------------------------- */

interface NavItemProps {
  readonly icon: IconName;
  readonly label: string;
  readonly hint: string;
  readonly active: boolean;
  readonly onSelect: () => void;
}

function NavItem({ icon, label, hint, active, onSelect }: NavItemProps) {
  return (
    <button
      type="button"
      role="listitem"
      className="aq-nav__item"
      aria-current={active ? 'page' : undefined}
      onClick={onSelect}
    >
      <Icon name={icon} size={18} />
      <span className="aq-stack" style={{ gap: 0 }}>
        <span>{label}</span>
        <span className="aq-text-xs aq-text-muted" style={{ fontWeight: 500 }}>
          {hint}
        </span>
      </span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

interface SettingsDialogProps {
  readonly t: Strings;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly locale: Locale;
  readonly onLocale: (locale: Locale) => void;
  readonly theme: ThemePreference;
  readonly onTheme: (theme: ThemePreference) => void;
  readonly haptics: boolean;
  readonly onHaptics: (value: boolean) => void;
  readonly keepAwake: boolean;
  readonly onKeepAwake: (value: boolean) => void;
  readonly notePromptOnScan: boolean;
  readonly onNotePrompt: (value: boolean) => void;
  readonly deviceId: string;
}

function SettingsDialog({
  t,
  open,
  onClose,
  locale,
  onLocale,
  theme,
  onTheme,
  haptics,
  onHaptics,
  keepAwake,
  onKeepAwake,
  notePromptOnScan,
  onNotePrompt,
  deviceId,
}: SettingsDialogProps) {
  const themeOptions: readonly { value: ThemePreference; label: string }[] = [
    { value: 'system', label: t.themeSystem },
    { value: 'light', label: t.themeLight },
    { value: 'dark', label: t.themeDark },
  ];

  return (
    <Dialog open={open} title={t.settingsTitle} onClose={onClose} closeLabel={t.close}>
      <div className="aq-stack">
        <div className="aq-row aq-row--between aq-row--wrap">
          <span className="aq-text-sm">{t.appearance}</span>
          <div className="aq-modeswitch">
            {themeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className="aq-modeswitch__opt"
                aria-pressed={theme === option.value}
                onClick={() => onTheme(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="aq-row aq-row--between aq-row--wrap">
            <span className="aq-text-sm">{t.language}</span>
            <div className="aq-modeswitch">
              {LOCALES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="aq-modeswitch__opt"
                  aria-pressed={locale === option}
                  onClick={() => onLocale(option)}
                >
                  {localeLabel(option, locale)}
                </button>
              ))}
            </div>
          </div>
          <p className="aq-text-xs aq-text-muted" style={{ marginTop: 'var(--s-1)' }}>
            {t.languageHint}
          </p>
        </div>

        <div className="aq-row" style={{ marginTop: 'var(--s-2)' }}>
          <span className="aq-text-sm" style={{ fontWeight: 640 }}>
            {t.scannerSettings}
          </span>
        </div>

        <Toggle
          label={t.haptics}
          hint={t.hapticsHint}
          checked={haptics}
          onChange={onHaptics}
        />
        <Toggle
          label={t.notePrompt}
          hint={t.notePromptHint}
          checked={notePromptOnScan}
          onChange={onNotePrompt}
        />
        <Toggle
          label={t.keepAwake}
          hint={t.keepAwakeHint}
          checked={keepAwake}
          onChange={onKeepAwake}
        />

        <div
          className="aq-kv"
          style={{
            marginTop: 'var(--s-3)',
            paddingTop: 'var(--s-3)',
            borderTop: '1px solid var(--line)',
          }}
        >
          <span className="aq-kv__k">{t.deviceId}</span>
          <span
            className="aq-kv__v aq-mono aq-text-xs"
            title={deviceId === '' ? undefined : deviceId}
            style={{ overflowWrap: 'anywhere' }}
          >
            {deviceId === '' ? t.generating : `${deviceId.slice(0, 8)}…${deviceId.slice(-4)}`}
          </span>
        </div>

        <p className="aq-text-xs aq-text-muted">{t.deviceExplain}</p>

        <p className="aq-text-xs aq-text-muted">{t.noAnalytics}</p>
      </div>
    </Dialog>
  );
}

interface ToggleProps {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly onChange: (value: boolean) => void;
}

function Toggle({ label, hint, checked, onChange }: ToggleProps) {
  return (
    <label className="aq-row aq-row--between aq-row--wrap" style={{ cursor: 'pointer' }}>
      <span className="aq-stack" style={{ gap: 0, flex: '1 1 14rem' }}>
        <span className="aq-text-sm">{label}</span>
        {hint !== undefined ? <span className="aq-text-xs aq-text-muted">{hint}</span> : null}
      </span>
      <span className="aq-switch">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="aq-switch__track" aria-hidden="true">
          <span className="aq-switch__knob" />
        </span>
      </span>
    </label>
  )
}

