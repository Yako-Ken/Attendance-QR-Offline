import { useCallback, useEffect, useState } from 'react'
import type { AcademicYear, StudentProfile } from '../types/student'
import { nowIso } from '../lib/util/time'
import { randomUuid } from '../lib/util/uuid'
import {
  validateStudentDraft,
  type StudentDraft,
  type StudentFieldErrors,
} from '../lib/validation/student'
import { clearProfile, loadProfile, saveProfile } from '../services/storage/repository'
import type { Locale } from '../i18n'

export interface ProfileController {
  readonly profile: StudentProfile | null;
  readonly status: 'loading' | 'ready';
  readonly save: (draft: StudentDraft) => StudentFieldErrors | null;
  readonly clear: () => void;
}

/**
 * Owns the editable student profile.
 *
 * The Device ID lives elsewhere by design: it identifies this browser
 * installation and must survive every edit the student makes to their name,
 * student ID, or year.
 */
export function useStudentProfile(locale: Locale = 'en'): ProfileController {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');

  useEffect(() => {
    let active = true;
    void loadProfile()
      .then((stored) => {
        if (!active) return;
        setProfile(stored ?? null);
        setStatus('ready');
      })
      .catch(() => {
        // A failed load must not strand the student on the loading screen.
        if (active) setStatus('ready');
      });
    return () => {
      active = false;
    };
  }, []);

  const save = useCallback<ProfileController['save']>(
    (draft) => {
      const result = validateStudentDraft(draft, locale);
      if (!result.ok) return result.errors;

      const previous = profile;
      const next: StudentProfile = {
        id: previous?.id ?? randomUuid(),
        fullName: result.value.fullName,
        studentId: result.value.studentId,
        academicYear: result.value.academicYear satisfies AcademicYear,
        createdAt: previous?.createdAt ?? nowIso(),
        updatedAt: nowIso(),
      };

      setProfile(next);
      void saveProfile(next).catch(() => undefined);
      return null;
    },
    [profile, locale],
  );

  const clear = useCallback(() => {
    setProfile(null);
    setStatus('ready');
    void clearProfile().catch(() => undefined);
  }, []);

  return { profile, status, save, clear };
}

export function draftFromProfile(profile: StudentProfile | null): StudentDraft {
  return {
    fullName: profile?.fullName ?? '',
    studentId: profile?.studentId ?? '',
    academicYear: profile?.academicYear ?? '',
  }
}
