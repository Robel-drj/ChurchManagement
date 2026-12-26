import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { of, switchMap, tap } from 'rxjs';

import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';
import {
  ChurchProfileService,
  ChurchProfile,
  UpdateChurchProfileRequest,
} from '../../../core/service/church-profile.service';

@Component({
  selector: 'app-church-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class Profile implements OnInit, OnDestroy {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';
  profile: ChurchProfile | null = null;

  loading = false;
  saving = false;
  editing = false;

  // Local messages are translation keys; server messages pass through.
  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';
  successMessageKey = '';

  selectedLogoFile: File | null = null;
  localLogoPreviewUrl = '';

  form = {
    church_name: '',
    address: '',
    phone: '',
    email: '',
    logo_url: '',
  };

  constructor(
    private authService: AuthService,
    private profileService: ChurchProfileService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.errorMessageKey = 'churchAdmin.shared.noActiveMembershipFound';
      return;
    }

    this.churchId = membership.churchId;
    this.loadProfile();
  }

  ngOnDestroy(): void {
    this.clearLocalLogoSelection(false);
  }

  loadProfile(): void {
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';

    this.profileService.getProfile(this.churchId).subscribe({
      next: (response) => {
        this.profile = response.data;
        this.copyProfileToForm();
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.setErrorMessage(error, 'churchAdmin.profile.loadFailed');
        this.cdr.markForCheck();
      },
    });
  }

  startEditing(): void {
    if (!this.profile) return;

    this.clearLocalLogoSelection();
    this.copyProfileToForm();
    this.editing = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.cdr.markForCheck();
  }

  cancelEditing(): void {
    this.clearLocalLogoSelection();
    this.copyProfileToForm();
    this.editing = false;
    this.cdr.markForCheck();
  }

  get logoPreviewUrl(): string {
    return this.localLogoPreviewUrl || this.form.logo_url;
  }

  onLogoFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) return;

    const allowedTypes = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);

    if (!allowedTypes.has(file.type)) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.profile.invalidPhotoType';
      input.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.profile.photoTooLarge';
      input.value = '';
      return;
    }

    this.clearLocalLogoSelection();
    this.selectedLogoFile = file;
    this.localLogoPreviewUrl = URL.createObjectURL(file);
    this.errorMessage = '';
    this.errorMessageKey = '';
  }

  removeLogo(): void {
    this.clearLocalLogoSelection();
    this.form.logo_url = '';
  }

  saveProfile(): void {
    if (!this.form.church_name.trim()) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.profile.churchNameRequiredError';
      return;
    }

    if (this.form.church_name.trim().length < 2) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.profile.churchNameMinLength';
      return;
    }

    const payload: UpdateChurchProfileRequest = {
      church_name: this.form.church_name.trim(),
      address: this.form.address.trim() || null,
      phone: this.form.phone.trim() || null,
      email: this.form.email.trim() || null,
      logo_url: this.form.logo_url.trim() || null,
    };
    const selectedLogoFile = this.selectedLogoFile;
    let detailsSaved = false;

    this.saving = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';

    this.profileService
      .updateProfile(this.churchId, payload)
      .pipe(
        tap(() => {
          detailsSaved = true;
        }),
        switchMap((response) =>
          selectedLogoFile
            ? this.profileService.uploadLogo(this.churchId, selectedLogoFile)
            : of(response)
        )
      )
      .subscribe({
        next: (response) => {
          this.profile = response.data;
          this.clearLocalLogoSelection();
          this.copyProfileToForm();
          this.editing = false;
          this.saving = false;
          this.successMessage = selectedLogoFile
            ? ''
            : response.message || '';
          this.successMessageKey = selectedLogoFile
            ? 'churchAdmin.profile.updatedWithPhoto'
            : response.message
              ? ''
              : 'churchAdmin.profile.updated';
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.saving = false;
          this.setErrorMessage(
            error,
            detailsSaved && selectedLogoFile
              ? 'churchAdmin.profile.photoUploadFailed'
              : 'churchAdmin.profile.updateFailed'
          );
          this.cdr.markForCheck();
        },
      });
  }

  private copyProfileToForm(): void {
    if (!this.profile) return;

    this.form = {
      church_name: this.profile.church_name || '',
      address: this.profile.address || '',
      phone: this.profile.phone || '',
      email: this.profile.email || '',
      logo_url: this.profile.logo_url || '',
    };
  }

  private clearLocalLogoSelection(refreshView = true): void {
    const previewUrl = this.localLogoPreviewUrl;
    this.localLogoPreviewUrl = '';
    this.selectedLogoFile = null;

    if (previewUrl) {
      if (refreshView) {
        this.cdr.detectChanges();
      }

      URL.revokeObjectURL(previewUrl);
    }
  }

  statusLabel(status: string): string {
    const keys: Record<string, string> = {
      active: 'churchAdmin.shared.statusActive',
      pending: 'churchAdmin.shared.statusPending',
      suspended: 'churchAdmin.shared.statusSuspended',
    };
    const key = keys[status];
    return key ? this.i18n.t(key) : status;
  }

  private setErrorMessage(error: any, fallbackKey: string): void {
    const message =
      error?.error?.message || error?.error?.error?.message || error?.message;
    this.errorMessage = message || '';
    this.errorMessageKey = message ? '' : fallbackKey;
  }
}
