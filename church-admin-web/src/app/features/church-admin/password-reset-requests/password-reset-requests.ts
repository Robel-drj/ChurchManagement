import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  PasswordResetRequest,
  PasswordResetRequestService,
} from '../../../core/service/password-reset-request.service';
import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';

// Shared by church admin and secretary: members who cannot access
// email ask the church office to reset their password. Approve shows
// a temporary password ONCE to give the member in person; the member
// must change it after signing in.
@Component({
  selector: 'app-password-reset-requests',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './password-reset-requests.html',
  styleUrl: './password-reset-requests.scss',
})
export class PasswordResetRequests implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';
  requests: PasswordResetRequest[] = [];
  loading = false;
  busyId: string | null = null;

  errorMessageKey = '';
  errorMessage = '';
  successMessageKey = '';

  // Shown once after approve, then cleared when the admin closes it.
  temporaryPassword = '';
  temporaryForName = '';
  copied = false;

  constructor(
    private requestService: PasswordResetRequestService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();
    if (!membership?.churchId) {
      this.errorMessageKey = 'passwordResetRequests.selectChurchFirst';
      return;
    }
    this.churchId = membership.churchId;
    this.load();
  }

  load(): void {
    this.loading = true;
    this.cdr.markForCheck();
    this.requestService.getRequests(this.churchId).subscribe({
      next: (response) => {
        this.requests = response.data ?? [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.errorMessage =
          error?.error?.message || '';
        this.errorMessageKey = this.errorMessage
          ? ''
          : 'passwordResetRequests.loadFailed';
        this.cdr.markForCheck();
      },
    });
  }

  approve(request: PasswordResetRequest): void {
    if (!window.confirm(this.i18n.t('passwordResetRequests.approveConfirm', { name: request.memberName }))) {
      return;
    }
    this.busyId = request.id;
    this.errorMessageKey = '';
    this.errorMessage = '';
    this.successMessageKey = '';
    this.requestService.approve(this.churchId, request.id).subscribe({
      next: (response) => {
        this.busyId = null;
        this.temporaryPassword = response.data.temporaryPassword;
        this.temporaryForName = request.memberName;
        this.copied = false;
        this.requests = this.requests.filter((item) => item.id !== request.id);
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage = error?.error?.message || '';
        this.errorMessageKey = this.errorMessage
          ? ''
          : 'passwordResetRequests.actionFailed';
        this.cdr.markForCheck();
      },
    });
  }

  reject(request: PasswordResetRequest): void {
    if (!window.confirm(this.i18n.t('passwordResetRequests.rejectConfirm', { name: request.memberName }))) {
      return;
    }
    this.busyId = request.id;
    this.errorMessageKey = '';
    this.errorMessage = '';
    this.successMessageKey = '';
    this.requestService.reject(this.churchId, request.id).subscribe({
      next: () => {
        this.busyId = null;
        this.successMessageKey = 'passwordResetRequests.rejected';
        this.requests = this.requests.filter((item) => item.id !== request.id);
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage = error?.error?.message || '';
        this.errorMessageKey = this.errorMessage
          ? ''
          : 'passwordResetRequests.actionFailed';
        this.cdr.markForCheck();
      },
    });
  }

  copyTemporary(): void {
    void navigator.clipboard?.writeText(this.temporaryPassword).then(() => {
      this.copied = true;
      this.cdr.markForCheck();
    });
  }

  closeTemporary(): void {
    this.temporaryPassword = '';
    this.temporaryForName = '';
    this.copied = false;
  }

  trackByRequest(_index: number, request: PasswordResetRequest): string {
    return request.id;
  }
}
