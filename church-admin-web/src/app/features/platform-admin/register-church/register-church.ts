import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PlatformService } from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-register-church',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './register-church.html',
  styleUrl: './register-church.scss',
})
export class RegisterChurch {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly router = inject(Router);

  form = {
    churchName: '',
    address: '',
    phone: '',
    email: '',
    logoUrl: '',
  };

  loading = false;
  errorMessage = '';
  successMessage = '';

  // Local messages are translation keys so they follow the language;
  // server messages are shown as the server sent them.
  errorMessageKey = '';
  errorMessageParams: Record<string, string> | undefined;
  successMessageKey = '';
  successMessageParams: Record<string, string> | undefined;

  setErrorKey(key: string, params?: Record<string, string>): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.errorMessageKey = key;
    this.errorMessageParams = params;
  }

  setSuccessKey(key: string, params?: Record<string, string>): void {
    this.successMessage = '';
    this.successMessageKey = '';
    this.successMessageKey = key;
    this.successMessageParams = params;
  }

  submitForm(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';

    if (!this.form.churchName.trim()) {
      this.setErrorKey('platform.registerChurch.enterChurchName');
      return;
    }

    if (
      this.form.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.form.email.trim())
    ) {
      this.setErrorKey('platform.shared.validEmail');
      return;
    }

    this.loading = true;

    const payload = {
      churchName: this.form.churchName.trim(),
      address: this.form.address.trim() || undefined,
      phone: this.form.phone.trim() || undefined,
      email: this.form.email.trim() || undefined,
      logoUrl: this.form.logoUrl.trim() || undefined,
    };

    this.platformService.registerChurch(payload).subscribe({
      next: (response) => {
        this.loading = false;

        if (!response.success) {
          this.errorMessage =
          response.message ||
          this.i18n.t('platform.registerChurch.registrationFailed');
          return;
        }

        this.setSuccessKey('platform.registerChurch.registeredSuccess');

        const data = response.data as {
          church?: { id: string };
          id?: string;
        };

        const churchId = data.church?.id ?? data.id;

        if (churchId) {
   this.router.navigate(['/platform-admin/dashboard']);
        } else {
          this.router.navigate(['/platform-admin/dashboard']);
        }
      },
      error: (error) => {
        this.loading = false;
        this.errorMessage =
          error.error?.message ||
          this.i18n.t('platform.registerChurch.unableRegister');
      },
    });
  }

  cancel(): void {
    this.router.navigate(['/platform-admin/dashboard']);
  }
}