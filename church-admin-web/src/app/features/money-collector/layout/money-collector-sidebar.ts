import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-money-collector-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './money-collector-sidebar.html',
  styleUrl: './money-collector-sidebar.scss',
})
export class MoneyCollectorSidebar {
  readonly i18n = inject(LanguageService);
}