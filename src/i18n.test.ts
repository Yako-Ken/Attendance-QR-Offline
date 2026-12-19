/**
 * Bilingual dictionary contract: both locales must expose exactly the same
 * keys (a missing Arabic string would silently fall back to a wrong-typed
 * English value), and the locale helpers must behave.
 */
import { describe, expect, it } from 'vitest'
import { getStrings, isLocale, LOCALES, localeDir, localeLabel, STRINGS } from './i18n'

describe('STRINGS', () => {
  it('exposes identical keys in Arabic and English', () => {
    const arabicKeys = Object.keys(STRINGS.ar).sort();
    const englishKeys = Object.keys(STRINGS.en).sort();

    expect(arabicKeys).toEqual(englishKeys);
    expect(arabicKeys.length).toBeGreaterThan(100);
  });

  it('returns the dictionary for the requested locale', () => {
    expect(getStrings('ar')).toBe(STRINGS.ar);
    expect(getStrings('en')).toBe(STRINGS.en);
    expect(getStrings('ar').saveQr).not.toBe(getStrings('en').saveQr);
  });

  it('has no empty string values', () => {
    for (const locale of LOCALES) {
      for (const [key, value] of Object.entries(STRINGS[locale])) {
        if (typeof value === 'string') {
          expect(value.trim(), `${locale}.${key}`).not.toBe('');
        }
      }
    }
  });
});

describe('locale helpers', () => {
  it('isLocale accepts only ar/en', () => {
    expect(isLocale('ar')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('fr')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
    expect(isLocale(null)).toBe(false);
  });

  it('localeDir maps ar to rtl and en to ltr', () => {
    expect(localeDir('ar')).toBe('rtl');
    expect(localeDir('en')).toBe('ltr');
  });

  it('localeLabel names each language in the display language', () => {
    expect(localeLabel('ar', 'ar')).toBe('العربية');
    expect(localeLabel('en', 'ar')).toBe('English');
    expect(localeLabel('ar', 'en')).toBe('Arabic (RTL)');
    expect(localeLabel('en', 'en')).toBe('English');
  });
});
