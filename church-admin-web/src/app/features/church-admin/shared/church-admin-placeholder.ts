import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-church-admin-placeholder',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="placeholder-page">
      <div class="placeholder-card">
        <div class="placeholder-icon">✦</div>
        <h1>{{ displayTitle }}</h1>
        <p>{{ displayDescription }}</p>
        <span>{{ i18n.t('churchAdmin.placeholder.readyText') }}</span>
      </div>
    </div>
  `,
  styles: [`
    .placeholder-page {
      padding: 28px;
    }

    .placeholder-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 350px;
      padding: 30px;
      border: 1px solid #e8edf4;
      border-radius: 12px;
      background: white;
      text-align: center;
    }

    .placeholder-icon {
      display: grid;
      place-items: center;
      width: 55px;
      height: 55px;
      margin-bottom: 15px;
      border-radius: 14px;
      background: #edf2ff;
      color: #3158a6;
      font-size: 25px;
    }

    h1 {
      margin: 0 0 10px;
      color: #172033;
      font-size: 23px;
    }

    p {
      margin: 0 0 15px;
      color: #778196;
      font-size: 14px;
    }

    span {
      color: #3158a6;
      font-size: 12px;
      font-weight: 600;
    }
  `],
})
export class ChurchAdminPlaceholder implements OnInit {
  readonly i18n = inject(LanguageService);

  // Route data titles/descriptions are shown as provided; only the
  // built-in defaults are translated.
  title = '';
  description = '';

  get displayTitle(): string {
    return this.title || this.i18n.t('churchAdmin.placeholder.defaultTitle');
  }

  get displayDescription(): string {
    return (
      this.description ||
      this.i18n.t('churchAdmin.placeholder.defaultDescription')
    );
  }

  constructor(private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.route.data.subscribe((data) => {
      this.title = data['title'] || '';
      this.description = data['description'] || '';
    });
  }
}