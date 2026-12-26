
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { LanguageService } from '../../../core/i18n/language.service';
import { LanguageToggle } from '../../../core/i18n/language-toggle';

@Component({
  selector: 'app-no-access',
  standalone: true,
  imports: [RouterLink, LanguageToggle],
  template: `
    <div
      style="position: fixed; top: 16px; right: 16px; color: #0f172a"
    >
      <app-language-toggle></app-language-toggle>
    </div>
    <main class="no-access">
      <h1>{{ i18n.t('auth.noAccess.title') }}</h1>
      <p>{{ i18n.t('auth.noAccess.text') }}</p>
      <a routerLink="/login">{{ i18n.t('auth.noAccess.returnToLogin') }}</a>
    </main>
  `,
  styles: [`
    .no-access {
      min-height: 100vh;
      display: grid;
      place-content: center;
      text-align: center;
      padding: 24px;
      font-family: Arial, sans-serif;
    }

    p {
      color: #64748b;
      max-width: 480px;
      line-height: 1.6;
    }

    a {
      color: #1d4ed8;
    }
  `],
})
export class NoAccess {
  readonly i18n = inject(LanguageService);
}
