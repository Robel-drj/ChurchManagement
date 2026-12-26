import { Component, inject } from '@angular/core';

import { AppLanguage, LanguageService } from './language.service';

@Component({
  selector: 'app-language-toggle',
  standalone: true,
  template: `
    <div
      class="language-toggle"
      role="group"
      [attr.aria-label]="i18n.t('common.language')"
    >
      <button
        type="button"
        [class.active]="i18n.language() === 'en'"
        (click)="setLanguage('en')"
      >
        EN
      </button>
      <button
        type="button"
        [class.active]="i18n.language() === 'am'"
        (click)="setLanguage('am')"
      >
        አማርኛ
      </button>
    </div>
  `,
  styles: `
    .language-toggle {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border: 1px solid rgba(148, 163, 196, 0.45);
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.08);
    }

    .language-toggle button {
      border: 0;
      border-radius: 999px;
      padding: 5px 12px;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      opacity: 0.75;
      transition:
        background 0.2s,
        opacity 0.2s;
    }

    .language-toggle button:hover {
      opacity: 1;
    }

    .language-toggle button.active {
      background: #3867e8;
      color: #fff;
      opacity: 1;
    }
  `,
})
export class LanguageToggle {
  readonly i18n = inject(LanguageService);

  setLanguage(language: AppLanguage): void {
    this.i18n.setLanguage(language);
  }
}
