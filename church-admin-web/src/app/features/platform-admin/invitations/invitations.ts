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
        this.errorMessage = error.error?.message || 'Unable to load churches.';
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
          this.errorMessage = error.error?.message || 'Unable to load invitations.';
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
    this.successMessage = '';
    this.invitationToken = '';

    if (!this.createChurchId) {
      this.errorMessage = 'Please select a church.';
      return;
    }
    const email = this.invitedEmail.trim();
    const phone = this.invitedPhone.trim();
    if (!email) {
      this.errorMessage =
        'Invited email is required: the invitation is verified with an email code.';
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.errorMessage = 'Please enter a valid email address.';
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
          this.successMessage = response.message || 'Invitation created successfully.';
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
          this.errorMessage = error.error?.message || 'Unable to create invitation.';
          this.cdr.markForCheck();
        },
      });
  }

  revokeInvitation(invitation: ChurchInvitation): void {
    if (invitation.status !== 'pending') return;
    if (!window.confirm('Are you sure you want to revoke this invitation?')) return;
    this.errorMessage = '';
    this.successMessage = '';
    this.revokingId = invitation.id;
    this.platformService
      .revokeInvitation(invitation.church_id, invitation.id)
      .subscribe({
        next: (response) => {
          this.revokingId = null;
          this.successMessage = response.message || 'Invitation revoked successfully.';
          this.loadInvitations();
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.revokingId = null;
          this.errorMessage = error.error?.message || 'Unable to revoke invitation.';
          this.cdr.markForCheck();
        },
      });
  }

  regenerateInvitation(invitation: ChurchInvitation): void {
    if (invitation.status !== 'pending' && invitation.status !== 'expired') return;
    if (
      !window.confirm(
        'Generate a new link? Any previously shared link for this invitation will stop working.',
      )
    ) {
      return;
    }
    this.errorMessage = '';
    this.successMessage = '';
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
            response.message || 'A new invitation link was generated.';
          this.loadInvitations();
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.regeneratingId = null;
          this.errorMessage =
            error.error?.message || 'Unable to generate a new invitation link.';
          this.cdr.markForCheck();
        },
      });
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
      this.successMessage = 'Invitation link copied.';
      this.errorMessage = '';
    } catch {
      try {
        this.copyWithFallback(link);
        this.successMessage = 'Invitation link copied.';
        this.errorMessage = '';
      } catch {
        this.errorMessage =
          'Unable to copy automatically. Select the link and copy it manually.';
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
