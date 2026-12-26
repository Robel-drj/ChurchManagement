import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  PlatformService,
  PlatformAuditLog,
  PlatformChurch,
  saveBlob,
} from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-audit-logs',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './audit-logs.html',
  styleUrls: ['../shared/platform-page.scss', './audit-logs.scss'],
})
export class AuditLogs implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  logs: PlatformAuditLog[] = [];
  churches: PlatformChurch[] = [];

  search = '';
  selectedAction = '';
  selectedChurchId = '';
  dateFrom = '';
  dateTo = '';

  limit = 20;
  offset = 0;
  total = 0;

  loading = false;
  exporting = false;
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

  readonly actions = [
    { value: 'church.created', labelKey: 'platform.auditLogs.filterChurchCreated' },
    { value: 'church.updated', labelKey: 'platform.auditLogs.filterChurchUpdated' },
    { value: 'church.activated', labelKey: 'platform.auditLogs.filterChurchActivated' },
    { value: 'church.suspended', labelKey: 'platform.auditLogs.filterChurchSuspended' },
    { value: 'church.archived', labelKey: 'platform.auditLogs.filterChurchArchived' },
    { value: 'church.restored', labelKey: 'platform.auditLogs.filterChurchRestored' },
    { value: 'invitation.created', labelKey: 'platform.auditLogs.filterInvitationCreated' },
    { value: 'invitation.regenerated', labelKey: 'platform.auditLogs.filterInvitationRegenerated' },
    { value: 'invitation.revoked', labelKey: 'platform.auditLogs.filterInvitationRevoked' },
    { value: 'announcement.created', labelKey: 'platform.auditLogs.filterAnnouncementCreated' },
    { value: 'announcement.archived', labelKey: 'platform.auditLogs.filterAnnouncementArchived' },
    { value: 'subscription.plan_created', labelKey: 'platform.auditLogs.filterPlanCreated' },
    { value: 'subscription.plan_updated', labelKey: 'platform.auditLogs.filterPlanUpdated' },
    { value: 'subscription.created', labelKey: 'platform.auditLogs.filterSubscriptionAssigned' },
    { value: 'subscription.updated', labelKey: 'platform.auditLogs.filterSubscriptionUpdated' },
    { value: 'subscription.invoice_created', labelKey: 'platform.auditLogs.filterInvoiceCreated' },
    { value: 'subscription.invoice_updated', labelKey: 'platform.auditLogs.filterInvoiceUpdated' },
    { value: 'auth.platform_session_revoked', labelKey: 'platform.auditLogs.filterSessionRevoked' },
    { value: 'auth.platform_sessions_revoked', labelKey: 'platform.auditLogs.filterOtherSessionsRevoked' },
    { value: 'auth.platform_login_success', labelKey: 'platform.auditLogs.filterPlatformLogin' },
    { value: 'auth.platform_login_failed', labelKey: 'platform.auditLogs.filterPlatformLoginFailed' },
  ];

  ngOnInit(): void {
    this.loadChurches();
    this.loadAuditLogs();
  }

  loadChurches(): void {
    this.platformService.getChurches('', '', 100, 0).subscribe({
      next: (response) => {
        this.churches = response.data ?? [];
        this.cdr.markForCheck();
      },
      error: () => undefined,
    });
  }

  loadAuditLogs(): void {
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.platformService
      .getAuditLogs(this.limit, this.offset, this.search, this.selectedAction, {
        churchId: this.selectedChurchId,
        dateFrom: this.dateFrom,
        dateTo: this.dateTo,
      })
      .subscribe({
        next: (response) => {
          this.logs = response.data ?? [];
          this.total = response.pagination?.total ?? 0;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loading = false;
          this.errorMessage =
          error?.error?.message ||
          this.i18n.t('platform.auditLogs.unableLoad');
          this.cdr.markForCheck();
        },
      });
  }

  onFilterChange(): void {
    this.offset = 0;
    this.loadAuditLogs();
  }

  clearFilters(): void {
    this.search = '';
    this.selectedAction = '';
    this.selectedChurchId = '';
    this.dateFrom = '';
    this.dateTo = '';
    this.offset = 0;
    this.loadAuditLogs();
  }

  exportCsv(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.exporting = true;
    this.platformService
      .downloadReport('audit-logs', {
        search: this.search.trim(),
        action: this.selectedAction,
        churchId: this.selectedChurchId,
        dateFrom: this.dateFrom,
        dateTo: this.dateTo,
      })
      .subscribe({
        next: (blob) => {
          this.exporting = false;
          saveBlob(blob, 'platform-audit-logs.csv');
          this.setSuccessKey('platform.auditLogs.exported');
          this.cdr.markForCheck();
        },
        error: () => {
          this.exporting = false;
          this.setErrorKey('platform.auditLogs.unableExport');
          this.cdr.markForCheck();
        },
      });
  }

  previousPage(): void {
    if (this.offset === 0) return;
    this.offset = Math.max(0, this.offset - this.limit);
    this.loadAuditLogs();
  }

  nextPage(): void {
    if (this.offset + this.limit >= this.total) return;
    this.offset += this.limit;
    this.loadAuditLogs();
  }

  get currentPage(): number {
    return this.total === 0 ? 0 : Math.floor(this.offset / this.limit) + 1;
  }

  get totalPages(): number {
    return Math.ceil(this.total / this.limit);
  }

  formatAction(action: string): string {
    return this.actionLabel(action);
  }


  actionLabel(action: string): string {
    const keys: Record<string, string> = {
      'church.created': 'platform.shared.activityChurchCreated',
      'church.updated': 'platform.shared.activityChurchUpdated',
      'church.activated': 'platform.shared.activityChurchActivated',
      'church.suspended': 'platform.shared.activityChurchSuspended',
      'church.archived': 'platform.shared.activityChurchArchived',
      'church.restored': 'platform.shared.activityChurchRestored',
      'invitation.created': 'platform.shared.activityInvitationCreated',
      'invitation.regenerated': 'platform.shared.activityInvitationRegenerated',
      'invitation.revoked': 'platform.shared.activityInvitationRevoked',
      'announcement.created': 'platform.shared.activityAnnouncementCreated',
      'announcement.archived': 'platform.shared.activityAnnouncementArchived',
      'subscription.plan_created': 'platform.shared.activitySubscriptionPlanCreated',
      'subscription.plan_updated': 'platform.shared.activitySubscriptionPlanUpdated',
      'subscription.created': 'platform.shared.activitySubscriptionCreated',
      'subscription.updated': 'platform.shared.activitySubscriptionUpdated',
      'subscription.invoice_created': 'platform.shared.activitySubscriptionInvoiceCreated',
      'subscription.invoice_updated': 'platform.shared.activitySubscriptionInvoiceUpdated',
      'auth.platform_session_revoked': 'platform.shared.activitySessionRevoked',
      'auth.platform_sessions_revoked': 'platform.shared.activitySessionsRevoked',
      'auth.platform_login_success': 'platform.shared.activityLoginSuccess',
      'auth.platform_login_failed': 'platform.shared.activityLoginFailed',
    };
    const key = keys[action];
    if (key) return this.i18n.t(key);
    return (action || '')
      .split(/[._]/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  actorLabel(log: PlatformAuditLog): string {
    return (
      log.actorLabel ||
      this.i18n.t('platform.shared.platformAdministratorFallback')
    );
  }

  churchName(log: PlatformAuditLog): string {
    return (
      log.churchName ||
      log.church_name ||
      this.i18n.t('platform.shared.platformWide')
    );
  }

  ipAddress(log: PlatformAuditLog): string {
    return log.ipAddress || log.ip_address || '—';
  }

  createdAt(log: PlatformAuditLog): string | undefined {
    return log.createdAt || log.created_at;
  }

  formatDetails(details: Record<string, unknown> | null): string {
    return details
      ? JSON.stringify(details, null, 2)
      : this.i18n.t('platform.auditLogs.noAdditionalDetails');
  }

  goBack(): void {
    void this.router.navigate(['/platform-admin/dashboard']);
  }
}
