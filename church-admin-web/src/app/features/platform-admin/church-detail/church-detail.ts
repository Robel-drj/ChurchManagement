import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import {
  PlatformService,
  ChurchDetail,
  ChurchInvitation,
  InvitationSummary,
  ChurchSubscription,
} from '../../../core/service/platform.service';

@Component({
  selector: 'app-church-details',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './church-detail.html',
  styleUrls: ['../shared/platform-page.scss', './church-detail.scss'],
})
export class ChurchDetailPage implements OnInit {
  private readonly platformService = inject(PlatformService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';
  church: ChurchDetail | null = null;
  latestInvitation: ChurchInvitation | null = null;
  invitationSummary: InvitationSummary | null = null;
  subscription: ChurchSubscription | null = null;

  form = { churchName: '', address: '', phone: '', email: '', logoUrl: '' };

  loading = false;
  saving = false;
  changingStatus = false;
  showArchiveForm = false;
  archiveReason = '';

  errorMessage = '';
  successMessage = '';

  ngOnInit(): void {
    this.churchId = this.route.snapshot.paramMap.get('churchId') || '';
    if (!this.churchId) {
      this.errorMessage = 'Church ID was not provided.';
      return;
    }
    this.loadChurch();
  }

  get isArchived(): boolean {
    return this.church?.status === 'archived';
  }

  loadChurch(): void {
    this.loading = true;
    this.errorMessage = '';
    this.platformService
      .getChurch(this.churchId)
      .pipe(
        finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.errorMessage = 'Unable to load church information.';
            return;
          }
          // Supports { data: church } and { data: { church, ... } }.
          const result = response.data as ChurchDetail & {
            church?: ChurchDetail;
          };
          const church = result?.church ?? result;
          if (!church?.id) {
            this.errorMessage = 'The server returned invalid church information.';
            return;
          }
          this.church = church;
          this.latestInvitation =
            result.latestInvitation ?? church.latestInvitation ?? null;
          if (!this.latestInvitation && church.latest_invitation_status) {
            this.latestInvitation = {
              id: '',
              church_id: church.id,
              church_name: church.church_name,
              invited_email: null,
              invited_phone: null,
              status: church.latest_invitation_status as ChurchInvitation['status'],
              expires_at: church.latest_invitation_expires_at ?? '',
              accepted_at: null,
              created_at: church.latest_invitation_created_at ?? '',
              role_name: null,
            };
          }
          this.invitationSummary =
            result.invitationSummary ?? church.invitationSummary ?? null;
          if (!this.invitationSummary) {
            const hasAcceptedAdmin =
              church.hasAcceptedAdmin ?? church.has_accepted_admin;
            if (hasAcceptedAdmin !== undefined) {
              this.invitationSummary = { hasAcceptedAdmin };
            }
          }
          const rawSubscription =
            result.subscription ?? church.subscription ?? null;
          this.subscription = rawSubscription
            ? {
                ...rawSubscription,
                plan_id:
                  rawSubscription.plan_id ?? rawSubscription.planId ?? '',
                plan_name:
                  rawSubscription.plan_name ?? rawSubscription.planName ?? null,
                effective_status:
                  rawSubscription.effective_status ??
                  rawSubscription.effectiveStatus,
                starts_at:
                  rawSubscription.starts_at ?? rawSubscription.startsAt ?? '',
                ends_at: rawSubscription.ends_at ?? rawSubscription.endsAt ?? null,
                renewal_at:
                  rawSubscription.renewal_at ?? rawSubscription.renewalAt ?? null,
                trial_ends_at:
                  rawSubscription.trial_ends_at ??
                  rawSubscription.trialEndsAt ??
                  null,
              }
            : null;
          this.form = {
            churchName: church.church_name || '',
            address: church.address || '',
            phone: church.phone || '',
            email: church.email || '',
            logoUrl: church.logo_url || '',
          };
        },
        error: (error) => {
          this.errorMessage =
            error.error?.message || 'Unable to load church information.';
        },
      });
  }

  saveChanges(): void {
    if (!this.church || this.isArchived) return;
    this.errorMessage = '';
    this.successMessage = '';
    if (!this.form.churchName.trim()) {
      this.errorMessage = 'Church name is required.';
      return;
    }
    if (
      this.form.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.form.email.trim())
    ) {
      this.errorMessage = 'Please enter a valid email address.';
      return;
    }
    this.saving = true;
    this.platformService
      .updateChurch(this.churchId, {
        churchName: this.form.churchName.trim(),
        address: this.form.address.trim(),
        phone: this.form.phone.trim(),
        email: this.form.email.trim(),
        logoUrl: this.form.logoUrl.trim(),
      })
      .pipe(
        finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.errorMessage = response.message || 'Unable to update church.';
            return;
          }
          this.successMessage = 'Church information updated successfully.';
          this.loadChurch();
        },
        error: (error) => {
          this.errorMessage =
            error.error?.message || 'Unable to update church information.';
        },
      });
  }

  changeStatus(status: 'active' | 'suspended'): void {
    if (!this.church || this.changingStatus || this.isArchived) return;
    const action = status === 'active' ? 'activate' : 'suspend';
    if (!window.confirm(`Are you sure you want to ${action} ${this.church.church_name}?`)) {
      return;
    }
    this.errorMessage = '';
    this.successMessage = '';
    this.changingStatus = true;
    this.platformService
      .changeChurchStatus(this.churchId, status)
      .pipe(
        finalize(() => {
          this.changingStatus = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.errorMessage = response.message || `Unable to ${action} church.`;
            return;
          }
          this.successMessage =
            status === 'active'
              ? 'Church activated successfully.'
              : 'Church suspended successfully.';
          this.loadChurch();
        },
        error: (error) => {
          this.errorMessage = error.error?.message || `Unable to ${action} church.`;
        },
      });
  }

  openArchiveForm(): void {
    this.archiveReason = '';
    this.showArchiveForm = true;
  }

  cancelArchive(): void {
    this.showArchiveForm = false;
    this.archiveReason = '';
  }

  confirmArchive(): void {
    if (!this.church || this.changingStatus) return;
    if (!this.archiveReason.trim()) {
      this.errorMessage = 'A reason is required to archive a church.';
      return;
    }
    this.errorMessage = '';
    this.successMessage = '';
    this.changingStatus = true;
    this.platformService
      .archiveChurch(this.churchId, this.archiveReason.trim())
      .pipe(
        finalize(() => {
          this.changingStatus = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.errorMessage = response.message || 'Unable to archive church.';
            return;
          }
          this.showArchiveForm = false;
          this.successMessage = 'Church archived successfully.';
          this.loadChurch();
        },
        error: (error) => {
          this.errorMessage = error.error?.message || 'Unable to archive church.';
        },
      });
  }

  restoreChurch(): void {
    if (!this.church || this.changingStatus) return;
    const previous = this.church.previous_status || 'pending';
    if (
      !window.confirm(
        `Restore ${this.church.church_name} to its previous status (${previous})?`,
      )
    ) {
      return;
    }
    this.errorMessage = '';
    this.successMessage = '';
    this.changingStatus = true;
    this.platformService
      .restoreChurch(this.churchId)
      .pipe(
        finalize(() => {
          this.changingStatus = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.errorMessage = response.message || 'Unable to restore church.';
            return;
          }
          this.successMessage = 'Church restored successfully.';
          this.loadChurch();
        },
        error: (error) => {
          this.errorMessage = error.error?.message || 'Unable to restore church.';
        },
      });
  }

  get statusClass(): string {
    return this.church?.status || 'pending';
  }

  get invitationExpiringSoon(): boolean {
    if (!this.latestInvitation || this.latestInvitation.status !== 'pending') {
      return false;
    }
    const expires = new Date(this.latestInvitation.expires_at).getTime();
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    return expires > Date.now() && expires - Date.now() <= threeDays;
  }

  goBack(): void {
    void this.router.navigate(['/platform-admin/churches']);
  }
}
