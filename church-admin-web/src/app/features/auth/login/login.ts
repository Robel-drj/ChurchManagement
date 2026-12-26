
import { Component, inject } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { LanguageToggle } from '../../../core/i18n/language-toggle';
import { ActivatedRoute, Router } from '@angular/router';
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatProgressSpinnerModule,
    LanguageToggle,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  readonly i18n = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
private readonly router = inject(Router);
  loading = false;
  // Local messages are translation keys so they follow the language;
  // server messages are shown as the server sent them.
  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';

  loginForm = this.fb.nonNullable.group({
    identifier: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  submit(): void {
    if (this.loginForm.invalid || this.loading) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';

    this.authService.login(this.loginForm.getRawValue()).subscribe({
     next: () => {
  this.router.navigateByUrl(
    this.authService.getInitialRoute()
  );
},
      error: (error) => {
        this.loading = false;

        this.errorMessage = error.error?.message || error.message || '';
        this.errorMessageKey = this.errorMessage
          ? ''
          : 'auth.login.signInFailed';
      },
    });
  }
}
