import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  PlatformService,
  PlatformChurch,
  ChurchInvitation,
  InvitationStatus,
} from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

const STATUSES: InvitationStatus[] = [
  'pending',
  'accepted',
  'expired',
  'revoked',
  'expiring-soon',
];

@Component({
  selector: 'app-invitations',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './invitations.html',
  styleUrls: ['../shared/platform-page.scss', './invitations.scss'],
})
export class Invitations implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);

  churches: PlatformChurch[] = [];
  invitations: ChurchInvitation[] = [];

  // Create form
  createChurchId = '';
  invitedEmail = '';
  invitedPhone = '';
  invitationToken = '';
  invitationChurchName = '';

  // Global list filters
  search = '';
  selectedStatus: InvitationStatus | '' = '';
  filterChurchId = '';

  limit = 20;
  offset = 0;
  total = 0;

  loadingChurches = false;
  loadingInvitations = false;
  creating = false;
  revokingId: string | null = null;
  regeneratingId: string | null = null;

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
    const params = this.route.snapshot.queryParamMap;
    const status = params.get('status') as InvitationStatus | null;
    if (status && STATUSES.includes(status)) this.selectedStatus = status;
    const churchId = params.get('churchId') ?? '';
    if (churchId) {
      this.filterChurchId = churchId;
      this.createChurchId = churchId;
    }
    this.search = params.get('search') ?? '';
    this.loadChurches();
    this.loadInvitations();
  }

  loadChurches(): void {
    this.loadingChurches = true;
    this.platformService.getChurches('', '', 100, 0).subscribe({
      next: (response) => {
        this.loadingChurches = false;
        this.churches = response.data ?? [];
        if (!this.createChurchId) {
          const firstUsable = this.churches.find((c) => c.status !== 'archived');
          this.createChurchId = firstUsable?.id ?? '';
        }
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loadingChurches = false;
        this.errorMessage =
          error.error?.message || this.i18n.t('platform.shared.unableLoadChurches');
        this.cdr.markForCheck();
      },
    });
  }

  get usableChurches(): PlatformChurch[] {
    return this.churches.filter((church) => church.status !== 'archived');
  }

  loadInvitations(): void {
    this.loadingInvitations = true;
    this.platformService
      .getAllInvitations({
        search: this.search.trim(),
        status: this.selectedStatus,
        churchId: this.filterChurchId,
        limit: this.limit,
        offset: this.offset,
      })
      .subscribe({
        next: (response) => {
          this.loadingInvitations = false;
          this.invitations = response.data ?? [];
          this.total =
            response.pagination?.total ?? this.offset + this.invitations.length;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loadingInvitations = false;
          this.errorMessage =
          error.error?.message ||
          this.i18n.t('platform.invitations.unableLoadInvitations');
          this.cdr.markForCheck();
        },
      });
  }

  onFilterChange(): void {
    this.offset = 0;
    this.loadInvitations();
  }

  clearFilters(): void {
    this.search = '';
    this.selectedStatus = '';
    this.filterChurchId = '';
    this.offset = 0;
    this.loadInvitations();
  }

  createInvitation(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.invitationToken = '';

    if (!this.createChurchId) {
      this.setErrorKey('platform.shared.selectChurch');
      return;
    }
    const email = this.invitedEmail.trim();
    const phone = this.invitedPhone.trim();
    if (!email) {
      this.setErrorKey('platform.invitations.emailRequired');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.setErrorKey('platform.shared.validEmail');
      return;
    }

    this.creating = true;
    this.platformService
      .createInvitation(this.createChurchId, {
        invitedEmail: email,
        invitedPhone: phone || undefined,
      })
      .subscribe({
        next: (response) => {
          this.creating = false;
          this.successMessage =
          response.message ||
          this.i18n.t('platform.invitations.createdSuccess');
          this.invitationToken = response.data?.invitationToken || '';
          this.invitationChurchName =
            response.data?.churchName || this.createChurchName;
          this.invitedEmail = '';
          this.invitedPhone = '';
          this.offset = 0;
          this.loadInvitations();
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.creating = false;
          this.errorMessage =
          error.error?.message || this.i18n.t('platform.invitations.unableCreate');
          this.cdr.markForCheck();
        },
      });
  }

  revokeInvitation(invitation: ChurchInvitation): void {
    if (invitation.status !== 'pending') return;
    if (!window.confirm(this.i18n.t('platform.invitations.revokeConfirm')))
      return;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.revokingId = invitation.id;
    this.platformService
      .revokeInvitation(invitation.church_id, invitation.id)
      .subscribe({
        next: (response) => {
          this.revokingId = null;
          this.successMessage =
          response.message ||
          this.i18n.t('platform.invitations.revokedSuccess');
          this.loadInvitations();
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.revokingId = null;
          this.errorMessage =
          error.error?.message || this.i18n.t('platform.invitations.unableRevoke');
          this.cdr.markForCheck();
        },
      });
  }

  regenerateInvitation(invitation: ChurchInvitation): void {
    if (invitation.status !== 'pending' && invitation.status !== 'expired') return;
    if (
      !window.confirm(
        this.i18n.t('platform.invitations.regenerateConfirm'),
      )
    ) {
      return;
    }
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.invitationToken = '';
    this.regeneratingId = invitation.id;
    this.platformService
      .regenerateInvitation(invitation.church_id, invitation.id)
      .subscribe({
        next: (response) => {
          this.regeneratingId = null;
          this.invitationToken = response.data?.invitationToken || '';
          this.invitationChurchName =
            response.data?.churchName || invitation.church_name || '';
          this.successMessage =
            response.message ||
            this.i18n.t('platform.invitations.newLinkGenerated');
          this.loadInvitations();
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.regeneratingId = null;
          this.errorMessage =
            error.error?.message ||
            this.i18n.t('platform.invitations.unableGenerate');
          this.cdr.markForCheck();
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

  isExpiringSoon(invitation: ChurchInvitation): boolean {
    if (invitation.status !== 'pending') return false;
    const expires = new Date(invitation.expires_at).getTime();
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    return expires > Date.now() && expires - Date.now() <= threeDays;
  }

  async copyInvitationLink(): Promise<void> {
    const link = this.invitationLink;
    if (!link) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        this.copyWithFallback(link);
      }
      this.setSuccessKey('platform.invitations.linkCopied');
      this.errorMessage = '';
    this.errorMessageKey = '';
    } catch {
      try {
        this.copyWithFallback(link);
        this.setSuccessKey('platform.invitations.linkCopied');
        this.errorMessage = '';
    this.errorMessageKey = '';
      } catch {
        this.setErrorKey('platform.invitations.copyFailed');
      }
    }
    this.cdr.markForCheck();
  }

  get invitationLink(): string {
    if (!this.invitationToken) return '';
    const path = this.router.serializeUrl(
      this.router.createUrlTree(['/accept-invitation'], {
        queryParams: { token: this.invitationToken },
      }),
    );
    return new URL(path, window.location.origin).toString();
  }

  get createChurchName(): string {
    return (
      this.churches.find((church) => church.id === this.createChurchId)
        ?.church_name || ''
    );
  }

  get currentPage(): number {
    return this.total === 0 ? 0 : Math.floor(this.offset / this.limit) + 1;
  }

  get totalPages(): number {
    return Math.ceil(this.total / this.limit);
  }

  previousPage(): void {
    if (this.offset === 0) return;
    this.offset = Math.max(0, this.offset - this.limit);
    this.loadInvitations();
  }

  nextPage(): void {
    if (this.offset + this.limit >= this.total) return;
    this.offset += this.limit;
    this.loadInvitations();
  }

  private copyWithFallback(value: string): void {
    const textArea = document.createElement('textarea');
    textArea.value = value;
    textArea.setAttribute('readonly', '');
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.select();
    const copied = document.execCommand('copy');
    textArea.remove();
    if (!copied) throw new Error('Copy command was rejected.');
  }
}
