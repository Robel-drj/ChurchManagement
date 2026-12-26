import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-secretary-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './secretary-sidebar.html',
  styleUrl: './secretary-sidebar.scss',
})
export class SecretarySidebar {
  readonly i18n = inject(LanguageService);
}