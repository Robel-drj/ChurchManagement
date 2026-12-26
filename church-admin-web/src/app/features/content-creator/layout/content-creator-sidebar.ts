import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-content-creator-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './content-creator-sidebar.html',
  styleUrl: './content-creator-sidebar.scss',
})
export class ContentCreatorSidebar {
  readonly i18n = inject(LanguageService);
}