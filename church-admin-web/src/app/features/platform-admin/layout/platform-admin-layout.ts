import { Component, inject } from '@angular/core';
import {
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';

import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { LanguageToggle } from '../../../core/i18n/language-toggle';

@Component({
  selector: 'app-platform-admin-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LanguageToggle],
  templateUrl: './platform-admin-layout.html',
  styleUrl: './platform-admin-layout.scss',
})
export class PlatformAdminLayout {
  readonly i18n = inject(LanguageService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly userName =
    this.authService.getCurrentUser()?.fullName ?? '';

  logout(): void {
    this.authService.logout();
    void this.router.navigateByUrl('/login');
  }
}
