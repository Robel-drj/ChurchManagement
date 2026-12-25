import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  PlatformService,
  SecurityOverview,
  PlatformSession,
  PlatformAuditLog,
  saveBlob,
} from '../../../core/service/platform.service';

@Component({
  selector: 'app-security',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './security.html',
  styleUrls: ['../shared/platform-page.scss', './security.scss'],
})
export class Security implements OnInit {
  private readonly platformService = inject(PlatformService);
  private readonly cdr = inject(ChangeDetectorRef);

  overview: SecurityOverview | null = null;
  loginEvents: PlatformAuditLog[] = [];
  securityActions: PlatformAuditLog[] = [];
  alertMessages: string[] = [];
  failedLoginsLast7Days = 0;
  activeSessions = 0;
  loading = false;
  busyId: string | null = null;
  revokingOthers = false;
  exporting = false;
  errorMessage = '';
  successMessage = '';

  ngOnInit(): void {
    this.loadOverview();
  }

  loadOverview(): void {
    this.loading = true;
    this.errorMessage = '';
    this.platformService.getSecurityOverview().subscribe({
      next: (response) => {
        this.overview = response.data;
        this.loginEvents =
          response.data?.loginEvents ?? response.data?.events ?? [];
        this.securityActions = response.data?.actions ?? [];
        const alerts = response.data?.alerts;
        if (Array.isArray(alerts)) {
          this.alertMessages = alerts
            .map((alert) => alert.message ?? '')
            .filter(Boolean);
          this.failedLoginsLast7Days =
            response.data?.summary?.failedLoginsLast7Days ?? 0;
          this.activeSessions =
            response.data?.summary?.activeSessionCount ??
            response.data?.summary?.activeSessions ??
            0;
        } else {
          this.alertMessages = [];
          this.failedLoginsLast7Days = alerts?.failedLoginsLast7Days ?? 0;
          this.activeSessions = alerts?.activeSessions ?? 0;
        }
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.errorMessage =
          error.error?.message || 'Unable to load security information.';
        this.cdr.markForCheck();
      },
    });
  }

  private currentRefreshToken(): string | null {
    try {
      return sessionStorage.getItem('refreshToken');
    } catch {
      return null;
    }
  }

  sessionStatus(session: PlatformSession): string {
    return session.status || session.state || 'active';
  }

  isCurrent(session: PlatformSession): boolean {
    return Boolean(session.isCurrent ?? session.current);
  }

  revokeSession(session: PlatformSession): void {
    if (this.isCurrent(session)) return;
    if (
      !window.confirm(
        'Revoke this session? That device will need to sign in again.',
      )
    ) {
      return;
    }
    const token = this.currentRefreshToken();
    if (!token) {
      this.errorMessage = 'Your current session could not be verified. Sign in again.';
      return;
    }
    this.errorMessage = '';
    this.successMessage = '';
    this.busyId = session.id;
    this.platformService.revokeSession(session.id, token).subscribe({
      next: (response) => {
        this.busyId = null;
        this.successMessage = response.message || 'Session revoked.';
        this.loadOverview();
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage = error.error?.message || 'Unable to revoke session.';
        this.cdr.markForCheck();
      },
    });
  }

  revokeOtherSessions(): void {
    if (
      !window.confirm(
        'Revoke all other sessions? Every other device will need to sign in again. This device stays signed in.',
      )
    ) {
      return;
    }
    const token = this.currentRefreshToken();
    if (!token) {
      this.errorMessage = 'Your current session could not be verified. Sign in again.';
      return;
    }
    this.errorMessage = '';
    this.successMessage = '';
    this.revokingOthers = true;
    this.platformService.revokeOtherSessions(token).subscribe({
      next: (response) => {
        this.revokingOthers = false;
        this.successMessage =
          response.message || 'All other sessions have been revoked.';
        this.loadOverview();
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.revokingOthers = false;
        this.errorMessage =
          error.error?.message || 'Unable to revoke other sessions.';
        this.cdr.markForCheck();
      },
    });
  }

  exportAuditLogs(): void {
    this.exporting = true;
    this.platformService.downloadReport('audit-logs', {}).subscribe({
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

  formatAction(action: string): string {
    return (action || '')
      .split(/[._]/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  eventDate(event: PlatformAuditLog): string | undefined {
    return event.createdAt || event.created_at;
  }

  eventIp(event: PlatformAuditLog): string {
    return event.ipAddress || event.ip_address || '—';
  }
}
