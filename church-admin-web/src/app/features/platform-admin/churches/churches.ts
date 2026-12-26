import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  PlatformService,
  PlatformChurch,
  ChurchStatus,
  ChurchAttentionFilter,
} from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

const STATUSES: ChurchStatus[] = ['pending', 'active', 'suspended', 'archived'];
const ATTENTION: ChurchAttentionFilter[] = [
  'pending',
  'no-accepted-admin',
  'suspended',
  'archived',
  'subscription-expiring',
  'subscription-overdue',
];

@Component({
  selector: 'app-churches',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './churches.html',
  styleUrls: ['../shared/platform-page.scss', './churches.scss'],
})
export class Churches implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);

  churches: PlatformChurch[] = [];
  loading = false;
  errorMessage = '';
  successMessage = '';
  busyId: string | null = null;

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

  search = '';
  selectedStatus: ChurchStatus | '' = '';
  selectedAttention: ChurchAttentionFilter | '' = '';

  currentPage = 1;
  pageSize = 10;
  total = 0;

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const status = params.get('status') as ChurchStatus | null;
    if (status && STATUSES.includes(status)) this.selectedStatus = status;
    const attention = params.get('attention') as ChurchAttentionFilter | null;
    if (attention && ATTENTION.includes(attention)) {
      this.selectedAttention = attention;
    }
    this.search = params.get('search') ?? '';
    this.loadChurches();
  }

  loadChurches(): void {
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    const offset = (this.currentPage - 1) * this.pageSize;
    this.platformService
      .getChurches(
        this.selectedStatus,
        this.search.trim(),
        this.pageSize,
        offset,
        this.selectedAttention,
      )
      .subscribe({
        next: (response) => {
          this.churches = response.data ?? [];
          this.total =
            response.pagination?.total ??
            offset + (response.pagination?.returned ?? this.churches.length);
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loading = false;
          this.errorMessage =
          error.error?.message || this.i18n.t('platform.shared.unableLoadChurches');
          this.cdr.markForCheck();
        },
      });
  }

  onSearch(): void {
    this.currentPage = 1;
    this.loadChurches();
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.loadChurches();
  }

  clearFilters(): void {
    this.search = '';
    this.selectedStatus = '';
    this.selectedAttention = '';
    this.currentPage = 1;
    this.loadChurches();
  }

  viewChurch(church: PlatformChurch): void {
    void this.router.navigate(['/platform-admin/churches', church.id]);
  }

  registerChurch(): void {
    void this.router.navigate(['/platform-admin/churches/new']);
  }

  changeChurchStatus(church: PlatformChurch): void {
    if (church.status === 'archived') return;
    const newStatus = church.status === 'active' ? 'suspended' : 'active';
    const action = newStatus === 'active' ? 'activate' : 'suspend';
    if (
      !window.confirm(
        this.i18n.t(
          action === 'activate'
            ? 'platform.shared.confirmActivateChurch'
            : 'platform.shared.confirmSuspendChurch',
          { name: church.church_name },
        ),
      )
    ) {
      return;
    }
    this.busyId = church.id;
    this.platformService.changeChurchStatus(church.id, newStatus).subscribe({
      next: () => {
        this.busyId = null;
        this.setSuccessKey(
          action === 'activate'
            ? 'platform.shared.churchActivatedSuccess'
            : 'platform.shared.churchSuspendedSuccess',
        );
        this.loadChurches();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage =
          error.error?.message ||
          this.i18n.t(
            action === 'activate'
              ? 'platform.shared.unableActivateChurch'
              : 'platform.shared.unableSuspendChurch',
          );
        this.cdr.markForCheck();
      },
    });
  }

  archiveChurch(church: PlatformChurch): void {
    if (church.status === 'archived') return;
    const reason = window.prompt(
      this.i18n.t('platform.churches.archivePrompt', {
        name: church.church_name,
      }),
      '',
    );
    if (reason === null) return;
    if (!reason.trim()) {
      this.setErrorKey('platform.shared.archiveReasonRequired');
      return;
    }
    this.busyId = church.id;
    this.platformService.archiveChurch(church.id, reason.trim()).subscribe({
      next: () => {
        this.busyId = null;
        this.setSuccessKey('platform.shared.churchArchivedSuccess');
        this.loadChurches();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage =
          error.error?.message || this.i18n.t('platform.shared.unableArchiveChurch');
        this.cdr.markForCheck();
      },
    });
  }

  restoreChurch(church: PlatformChurch): void {
    if (
      !window.confirm(
        this.i18n.t('platform.shared.restoreConfirm', {
          name: church.church_name,
          status: this.statusLabel(church.previous_status || 'pending'),
        }),
      )
    ) {
      return;
    }
    this.busyId = church.id;
    this.platformService.restoreChurch(church.id).subscribe({
      next: () => {
        this.busyId = null;
        this.setSuccessKey('platform.shared.churchRestoredSuccess');
        this.loadChurches();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage =
          error.error?.message || this.i18n.t('platform.shared.unableRestoreChurch');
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

  get totalPages(): number {
    return this.total === 0 ? 0 : Math.ceil(this.total / this.pageSize);
  }

  get hasNextPage(): boolean {
    return this.currentPage < this.totalPages;
  }

  previousPage(): void {
    if (this.currentPage <= 1) return;
    this.currentPage--;
    this.loadChurches();
  }

  nextPage(): void {
    if (!this.hasNextPage) return;
    this.currentPage++;
    this.loadChurches();
  }

  goBack(): void {
    void this.router.navigate(['/platform-admin/dashboard']);
  }
}
