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
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-security',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './security.html',
  styleUrls: ['../shared/platform-page.scss', './security.scss'],
})
export class Security implements OnInit {
  readonly i18n = inject(LanguageService);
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
    this.loadOverview();
  }

  loadOverview(): void {
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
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
          error.error?.message ||
          this.i18n.t('platform.security.unableLoad');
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
        this.i18n.t('platform.security.revokeConfirm'),
      )
    ) {
      return;
    }
    const token = this.currentRefreshToken();
    if (!token) {
      this.setErrorKey('platform.security.sessionNotVerified');
      return;
    }
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.busyId = session.id;
    this.platformService.revokeSession(session.id, token).subscribe({
      next: (response) => {
        this.busyId = null;
        this.successMessage =
          response.message || this.i18n.t('platform.security.sessionRevoked');
        this.loadOverview();
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage =
          error.error?.message ||
          this.i18n.t('platform.security.unableRevoke');
        this.cdr.markForCheck();
      },
    });
  }

  revokeOtherSessions(): void {
    if (
      !window.confirm(
        this.i18n.t('platform.security.revokeAllConfirm'),
      )
    ) {
      return;
    }
    const token = this.currentRefreshToken();
    if (!token) {
      this.setErrorKey('platform.security.sessionNotVerified');
      return;
    }
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.revokingOthers = true;
    this.platformService.revokeOtherSessions(token).subscribe({
      next: (response) => {
        this.revokingOthers = false;
        this.successMessage =
          response.message ||
          this.i18n.t('platform.security.allOtherRevoked');
        this.loadOverview();
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.revokingOthers = false;
        this.errorMessage =
          error.error?.message ||
          this.i18n.t('platform.security.unableRevokeOthers');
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
        this.setSuccessKey('platform.security.exported');
        this.cdr.markForCheck();
      },
      error: () => {
        this.exporting = false;
        this.setErrorKey('platform.security.unableExport');
        this.cdr.markForCheck();
      },
    });
  }

  formatAction(action: string): string {
    return this.actionLabel(action);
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

  eventDate(event: PlatformAuditLog): string | undefined {
    return event.createdAt || event.created_at;
  }

  eventIp(event: PlatformAuditLog): string {
    return event.ipAddress || event.ip_address || '—';
  }
}
