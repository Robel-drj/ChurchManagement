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

@Component({
  selector: 'app-audit-logs',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './audit-logs.html',
  styleUrls: ['../shared/platform-page.scss', './audit-logs.scss'],
})
export class AuditLogs implements OnInit {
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

  readonly actions = [
    { value: 'church.created', label: 'Church Created' },
    { value: 'church.updated', label: 'Church Updated' },
    { value: 'church.activated', label: 'Church Activated' },
    { value: 'church.suspended', label: 'Church Suspended' },
    { value: 'church.archived', label: 'Church Archived' },
    { value: 'church.restored', label: 'Church Restored' },
    { value: 'invitation.created', label: 'Invitation Created' },
    { value: 'invitation.regenerated', label: 'Invitation Link Regenerated' },
    { value: 'invitation.revoked', label: 'Invitation Revoked' },
    { value: 'announcement.created', label: 'Announcement Created' },
    { value: 'announcement.archived', label: 'Announcement Archived' },
    { value: 'subscription.plan_created', label: 'Subscription Plan Created' },
    { value: 'subscription.plan_updated', label: 'Subscription Plan Updated' },
    { value: 'subscription.created', label: 'Subscription Assigned' },
    { value: 'subscription.updated', label: 'Subscription Updated' },
    { value: 'subscription.invoice_created', label: 'Invoice Created' },
    { value: 'subscription.invoice_updated', label: 'Invoice Updated' },
    { value: 'auth.platform_session_revoked', label: 'Session Revoked' },
    { value: 'auth.platform_sessions_revoked', label: 'Other Sessions Revoked' },
    { value: 'auth.platform_login_success', label: 'Platform Login' },
    { value: 'auth.platform_login_failed', label: 'Platform Login Failed' },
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
          this.errorMessage = error?.error?.message || 'Unable to load audit logs.';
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
    this.successMessage = '';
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
          this.successMessage = 'Audit logs exported.';
          this.cdr.markForCheck();
        },
        error: () => {
          this.exporting = false;
          this.errorMessage = 'Unable to export audit logs.';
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
    return (action || '')
      .split(/[._]/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  actorLabel(log: PlatformAuditLog): string {
    return log.actorLabel || 'Platform administrator';
  }

  churchName(log: PlatformAuditLog): string {
    return log.churchName || log.church_name || 'Platform-wide';
  }

  ipAddress(log: PlatformAuditLog): string {
    return log.ipAddress || log.ip_address || '—';
  }

  createdAt(log: PlatformAuditLog): string | undefined {
    return log.createdAt || log.created_at;
  }

  formatDetails(details: Record<string, unknown> | null): string {
    return details ? JSON.stringify(details, null, 2) : 'No additional details';
  }

  goBack(): void {
    void this.router.navigate(['/platform-admin/dashboard']);
  }
}
