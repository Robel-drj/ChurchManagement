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
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-church-details',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './church-detail.html',
  styleUrls: ['../shared/platform-page.scss', './church-detail.scss'],
})
export class ChurchDetailPage implements OnInit {
  readonly i18n = inject(LanguageService);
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

  ngOnInit(): void {
    this.churchId = this.route.snapshot.paramMap.get('churchId') || '';
    if (!this.churchId) {
      this.setErrorKey('platform.churchDetail.churchIdMissing');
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
    this.errorMessageKey = '';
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
            this.setErrorKey('platform.churchDetail.unableLoad');
            return;
          }
          // Supports { data: church } and { data: { church, ... } }.
          const result = response.data as ChurchDetail & {
            church?: ChurchDetail;
          };
          const church = result?.church ?? result;
          if (!church?.id) {
            this.setErrorKey('platform.churchDetail.invalidInfo');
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
            error.error?.message ||
            this.i18n.t('platform.churchDetail.unableLoad');
        },
      });
  }

  saveChanges(): void {
    if (!this.church || this.isArchived) return;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    if (!this.form.churchName.trim()) {
      this.setErrorKey('platform.churchDetail.churchNameRequired');
      return;
    }
    if (
      this.form.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.form.email.trim())
    ) {
      this.setErrorKey('platform.shared.validEmail');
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
            this.errorMessage =
              response.message ||
              this.i18n.t('platform.churchDetail.unableUpdate');
            return;
          }
          this.setSuccessKey('platform.churchDetail.updatedSuccess');
          this.loadChurch();
        },
        error: (error) => {
          this.errorMessage =
            error.error?.message ||
            this.i18n.t('platform.churchDetail.unableUpdateInfo');
        },
      });
  }

  changeStatus(status: 'active' | 'suspended'): void {
    if (!this.church || this.changingStatus || this.isArchived) return;
    const action = status === 'active' ? 'activate' : 'suspend';
    if (
      !window.confirm(
        this.i18n.t(
          action === 'activate'
            ? 'platform.shared.confirmActivateChurch'
            : 'platform.shared.confirmSuspendChurch',
          { name: this.church.church_name },
        ),
      )
    ) {
      return;
    }
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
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
            this.errorMessage =
              response.message ||
              this.i18n.t(
                action === 'activate'
                  ? 'platform.shared.unableActivateChurch'
                  : 'platform.shared.unableSuspendChurch',
              );
            return;
          }
          this.setSuccessKey(
            status === 'active'
              ? 'platform.shared.churchActivatedSuccess'
              : 'platform.shared.churchSuspendedSuccess',
          );
          this.loadChurch();
        },
        error: (error) => {
          this.errorMessage =
            error.error?.message ||
            this.i18n.t(
              action === 'activate'
                ? 'platform.shared.unableActivateChurch'
                : 'platform.shared.unableSuspendChurch',
            );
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
      this.setErrorKey('platform.shared.archiveReasonRequired');
      return;
    }
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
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
            this.errorMessage =
              response.message ||
              this.i18n.t('platform.shared.unableArchiveChurch');
            return;
          }
          this.showArchiveForm = false;
          this.setSuccessKey('platform.shared.churchArchivedSuccess');
          this.loadChurch();
        },
        error: (error) => {
          this.errorMessage =
            error.error?.message ||
            this.i18n.t('platform.shared.unableArchiveChurch');
        },
      });
  }

  restoreChurch(): void {
    if (!this.church || this.changingStatus) return;
    const previous = this.church.previous_status || 'pending';
    if (
      !window.confirm(
        this.i18n.t('platform.shared.restoreConfirm', {
          name: this.church.church_name,
          status: this.statusLabel(previous),
        }),
      )
    ) {
      return;
    }
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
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
            this.errorMessage =
              response.message ||
              this.i18n.t('platform.shared.unableRestoreChurch');
            return;
          }
          this.setSuccessKey('platform.shared.churchRestoredSuccess');
          this.loadChurch();
        },
        error: (error) => {
          this.errorMessage =
            error.error?.message ||
            this.i18n.t('platform.shared.unableRestoreChurch');
        },
      });
  }


  statusLabel(status: string | null | undefined): string {
    const keys: Record<string, string> = {
      pending: 'platform.shared.badgePending',
      active: 'platform.shared.badgeActive',
      suspended: 'platform.shared.badgeSuspended',
      archived: 'platform.shared.badgeArchived',
      accepted: 'platform.shared.badgeAccepted',
      expired: 'platform.shared.badgeExpired',
      revoked: 'platform.shared.badgeRevoked',
      trial: 'platform.shared.badgeTrial',
      past_due: 'platform.shared.badgePastDue',
      cancelled: 'platform.shared.badgeCancelled',
      scheduled: 'platform.shared.badgeScheduled',
      ended: 'platform.shared.badgeEnded',
      unpaid: 'platform.shared.badgeUnpaid',
      paid: 'platform.shared.badgePaid',
      void: 'platform.shared.badgeVoid',
    };
    const key = status ? keys[status] : undefined;
    return key ? this.i18n.t(key) : (status ?? '');
  }

  statusTitleLabel(status: string | null | undefined): string {
    const keys: Record<string, string> = {
      pending: 'platform.shared.statusPending',
      active: 'platform.shared.statusActive',
      suspended: 'platform.shared.statusSuspended',
      archived: 'platform.shared.statusArchived',
    };
    const key = status ? keys[status] : undefined;
    return key
      ? this.i18n.t(key)
      : status
        ? status.charAt(0).toUpperCase() + status.slice(1)
        : '';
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
