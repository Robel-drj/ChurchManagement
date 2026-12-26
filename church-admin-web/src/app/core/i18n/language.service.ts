import { Injectable, signal } from '@angular/core';

import { am, en } from './translations';

export type AppLanguage = 'en' | 'am';

const STORAGE_KEY = 'churchAdminLanguage';
const DICTIONARIES = { en, am } as const;

@Injectable({ providedIn: 'root' })
export class LanguageService {
  readonly language = signal<AppLanguage>(this.readStoredLanguage());

  constructor() {
    this.applyDocumentLanguage(this.language());
  }

  setLanguage(language: AppLanguage): void {
    this.language.set(language);
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Language still switches for this session if storage is unavailable.
    }
    this.applyDocumentLanguage(language);
  }

  /** Translate a dotted key, e.g. t('menus.members'). {name} placeholders
   *  are filled from params. Reading the signal here makes templates that
   *  call t() re-render instantly when the language changes. */
  t(key: string, params?: Record<string, string>): string {
    const dictionary: unknown = DICTIONARIES[this.language()];
    let value: unknown = dictionary;
    for (const part of key.split('.')) {
      if (value && typeof value === 'object' && part in value) {
        value = (value as Record<string, unknown>)[part];
      } else {
        return key;
      }
    }
    if (typeof value !== 'string') {
      return key;
    }
    if (!params) {
      return value;
    }
    return value.replace(/\{(\w+)\}/g, (match, name: string) =>
      params[name] ?? match,
    );
  }

  private readStoredLanguage(): AppLanguage {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'am' ? 'am' : 'en';
    } catch {
      return 'en';
    }
  }

  private applyDocumentLanguage(language: AppLanguage): void {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }
}
