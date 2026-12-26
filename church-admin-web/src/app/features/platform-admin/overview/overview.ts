import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  PlatformService,
  PlatformChurch,
  ChurchStatus,
  DashboardSummary,
  NeedsAttentionCounts,
  PlatformAuditLog,
} from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

const EMPTY_SUMMARY: DashboardSummary = {
  totalChurches: 0,
  activeChurches: 0,
  pendingChurches: 0,
  suspendedChurches: 0,
  archivedChurches: 0,
  pendingInvitations: 0,
  expiringSoonInvitations: 0,
  expiredInvitations: 0,
  churchesWithoutAcceptedAdmin: 0,
  newChurchesThisMonth: 0,
  registrationSeries: [],
  recentPlatformActivity: [],
  needsAttention: null,
};

@Component({
  selector: 'app-platform-admin-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './overview.html',
  styleUrls: ['../shared/platform-page.scss', './overview.scss'],
})
export class Overview implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  summary: DashboardSummary = { ...EMPTY_SUMMARY };
  attention: Partial<NeedsAttentionCounts> = {};
  churches: PlatformChurch[] = [];

  loadingSummary = false;
  loadingChurches = false;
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

  search = '';
  selectedStatus: ChurchStatus | '' = '';

  limit = 10;
  offset = 0;
  returned = 0;
  total = 0;

  ngOnInit(): void {
    this.loadDashboard();
  }

  loadDashboard(): void {
    this.loadSummary();
    this.loadChurches();
  }

  loadSummary(): void {
    this.loadingSummary = true;
    this.platformService.getDashboardSummary().subscribe({
      next: (response) => {
        this.summary = { ...EMPTY_SUMMARY, ...(response.data ?? {}) };
        this.attention = this.summary.needsAttention ?? {};
        this.loadingSummary = false;
        this.cdr.markForCheck();
        if (!this.summary.needsAttention) this.loadAttention();
      },
      error: (error) => {
        this.loadingSummary = false;
        this.errorMessage =
          error.error?.message ?? this.i18n.t('platform.overview.unableLoadStatistics');
        this.cdr.markForCheck();
      },
    });
  }

  private loadAttention(): void {
    this.platformService.getNeedsAttention().subscribe({
      next: (response) => {
        this.attention = response.data?.counts ?? {};
        this.cdr.markForCheck();
      },
      error: () => {
        // Needs-attention cards simply stay at zero if this fails.
      },
    });
  }

  loadChurches(): void {
    this.loadingChurches = true;
    this.platformService
      .getChurches(this.selectedStatus, this.search, this.limit, this.offset)
      .subscribe({
        next: (response) => {
          this.churches = response.data ?? [];
          this.returned = response.pagination?.returned ?? this.churches.length;
          this.total = response.pagination?.total ?? this.returned;
          this.loadingChurches = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loadingChurches = false;
          this.errorMessage = error.error?.message ?? this.i18n.t('platform.shared.unableLoadChurches');
          this.cdr.markForCheck();
        },
      });
  }

  searchChurches(): void {
    this.offset = 0;
    this.loadChurches();
  }

  filterByStatus(): void {
    this.offset = 0;
    this.loadChurches();
  }

  nextPage(): void {
    if (this.offset + this.limit >= this.total) return;
    this.offset += this.limit;
    this.loadChurches();
  }

  previousPage(): void {
    if (this.offset === 0) return;
    this.offset = Math.max(0, this.offset - this.limit);
    this.loadChurches();
  }

  get currentPage(): number {
    return Math.floor(this.offset / this.limit) + 1;
  }

  get totalPages(): number {
    return this.total === 0 ? 0 : Math.ceil(this.total / this.limit);
  }

  get maxRegistrations(): number {
    return Math.max(1, ...this.summary.registrationSeries.map((p) => p.count || 0));
  }

  // --- Overview design helpers (real summary data only) ---

  /** Cumulative registrations across the series, for the Total churches sparkline. */
  get cumulativeRegistrations(): number[] {
    let running = 0;
    return this.summary.registrationSeries.map((point) => {
      running += point.count || 0;
      return running;
    });
  }

  get registrationCounts(): number[] {
    return this.summary.registrationSeries.map((point) => point.count || 0);
  }

  /** SVG polyline points for a mini sparkline in a 100x32 viewBox. */
  sparklinePoints(values: number[]): string {
    if (values.length === 0) return '';
    const max = Math.max(1, ...values);
    if (values.length === 1) {
      const y = 30 - (values[0] / max) * 26;
      return `2,${y.toFixed(1)} 98,${y.toFixed(1)}`;
    }
    return values
      .map((value, index) => {
        const x = 2 + (index / (values.length - 1)) * 96;
        const y = 30 - ((value || 0) / max) * 26;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  /** Closed SVG path under a sparkline, for the soft area fill. */
  sparklineArea(values: number[]): string {
    const points = this.sparklinePoints(values);
    if (!points) return '';
    return `M ${points.split(' ').join(' L ')} L 98,32 L 2,32 Z`;
  }

  /** Honest share of a total as a 0-100 percentage (0 when total is 0). */
  sharePercent(part: number, total: number): number {
    if (!total) return 0;
    return Math.min(100, Math.round(((part || 0) / total) * 100));
  }

  /**
   * Truthful change in registrations between the last two months of the
   * series, e.g. "+2 vs last month" or "+50% vs last month".
   * Empty when there is not enough history to compare.
   */
  get registrationChangeLabel(): string {
    const counts = this.registrationCounts;
    if (counts.length < 2) return this.i18n.t('platform.overview.registeredThisMonth');
    const current = counts[counts.length - 1];
    const previous = counts[counts.length - 2];
    if (previous === 0) {
      return current === 0
        ? this.i18n.t('platform.overview.sameAsLastMonth')
        : this.i18n.t('platform.overview.vsLastMonthCount', {
            count: current + '',
          });
    }
    const percent = Math.round(((current - previous) / previous) * 100);
    const sign = percent > 0 ? '+' : '';
    return this.i18n.t('platform.overview.vsLastMonthPercent', {
      percent: `${sign}${percent}`,
    });
  }

  // Large line chart geometry (viewBox 0 0 640 280).
  private chartPoint(index: number, count: number): { x: number; y: number } {
    const series = this.summary.registrationSeries;
    const left = 44;
    const right = 624;
    const top = 24;
    const bottom = 236;
    const x =
      series.length <= 1
        ? (left + right) / 2
        : left + (index / (series.length - 1)) * (right - left);
    const y = bottom - ((count || 0) / this.maxRegistrations) * (bottom - top);
    return { x, y };
  }

  get lineChartPoints(): string {
    return this.summary.registrationSeries
      .map((point, index) => {
        const { x, y } = this.chartPoint(index, point.count);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  get lineChartArea(): string {
    const series = this.summary.registrationSeries;
    if (series.length === 0) return '';
    const points = this.lineChartPoints.split(' ');
    const firstX = points[0].split(',')[0];
    const lastX = points[points.length - 1].split(',')[0];
    return `M ${points.join(' L ')} L ${lastX},236 L ${firstX},236 Z`;
  }

  get lineChartDots(): { x: number; y: number; count: number; label: string }[] {
    return this.summary.registrationSeries.map((point, index) => ({
      ...this.chartPoint(index, point.count),
      count: point.count || 0,
      label: this.monthLabel(point.month),
    }));
  }

  /** Horizontal gridlines at 0, half of max, and max. */
  get lineChartGridlines(): { y: number; value: number }[] {
    const max = this.maxRegistrations;
    return [0, Math.ceil(max / 2), max]
      .filter((value, index, all) => all.indexOf(value) === index)
      .map((value) => ({ value, y: this.chartPoint(0, value).y }));
  }

  // Donut chart: church status distribution.
  get statusDistribution(): {
    status: ChurchStatus;
    label: string;
    count: number;
    percent: number;
    color: string;
    dashArray: string;
    dashOffset: number;
  }[] {
    const rows: { status: ChurchStatus; label: string; count: number; color: string }[] = [
      { status: 'active', label: this.i18n.t('platform.shared.statusActive'), count: this.summary.activeChurches, color: '#166534' },
      { status: 'pending', label: this.i18n.t('platform.shared.statusPending'), count: this.summary.pendingChurches, color: '#9a3412' },
      { status: 'suspended', label: this.i18n.t('platform.shared.statusSuspended'), count: this.summary.suspendedChurches, color: '#991b1b' },
      { status: 'archived', label: this.i18n.t('platform.shared.statusArchived'), count: this.summary.archivedChurches, color: '#374151' },
    ];
    const total = rows.reduce((sum, row) => sum + (row.count || 0), 0);
    const circumference = 2 * Math.PI * 70;
    let consumed = 0;
    return rows.map((row) => {
      const fraction = total ? (row.count || 0) / total : 0;
      const segment = {
        ...row,
        percent: total ? Math.round(fraction * 100) : 0,
        dashArray: `${(fraction * circumference).toFixed(2)} ${circumference.toFixed(2)}`,
        dashOffset: -consumed * circumference,
      };
      consumed += fraction;
      return segment;
    });
  }

  get statusTotal(): number {
    return this.statusDistribution.reduce((sum, row) => sum + (row.count || 0), 0);
  }

  // Progress card: needs-attention counts as bars relative to the largest.
  get attentionProgress(): {
    label: string;
    count: number;
    width: number;
    colorClass: string;
    link: string;
    queryParams: Record<string, string>;
  }[] {
    const rows: {
      label: string;
      count: number;
      colorClass: string;
      link: string;
      queryParams: Record<string, string>;
    }[] = [
      {
        label: this.i18n.t('platform.overview.attentionPendingChurches'),
        count: this.attentionCount('pendingChurches'),
        colorClass: 'orange',
        link: '/platform-admin/churches',
        queryParams: { attention: 'pending' },
      },
      {
        label: this.i18n.t('platform.overview.attentionNoAcceptedAdmin'),
        count: this.attentionCount('noAcceptedAdmin'),
        colorClass: 'orange',
        link: '/platform-admin/churches',
        queryParams: { attention: 'no-accepted-admin' },
      },
      {
        label: this.i18n.t('platform.overview.attentionExpiringInvitations'),
        count: this.attentionCount('expiringInvitations'),
        colorClass: 'blue',
        link: '/platform-admin/invitations',
        queryParams: { status: 'expiring-soon' },
      },
      {
        label: this.i18n.t('platform.overview.attentionExpiredInvitations'),
        count: this.attentionCount('expiredInvitations'),
        colorClass: 'red',
        link: '/platform-admin/invitations',
        queryParams: { status: 'expired' },
      },
      {
        label: this.i18n.t('platform.overview.attentionSubscriptionsExpiring'),
        count: this.attentionCount('subscriptionExpiring'),
        colorClass: 'blue',
        link: '/platform-admin/subscriptions',
        queryParams: { attention: 'subscription-expiring' },
      },
      {
        label: this.i18n.t('platform.overview.attentionSubscriptionsOverdue'),
        count: this.attentionCount('subscriptionOverdue'),
        colorClass: 'red',
        link: '/platform-admin/subscriptions',
        queryParams: { attention: 'subscription-overdue' },
      },
    ];
    const max = Math.max(1, ...rows.map((row) => row.count || 0));
    return rows.map((row) => ({
      ...row,
      width: row.count ? Math.max(4, Math.round((row.count / max) * 100)) : 0,
    }));
  }

  monthLabel(month: string): string {
    const date = new Date(`${month}-01T00:00:00`);
    return Number.isNaN(date.getTime())
      ? month
      : date.toLocaleDateString(
          this.i18n.language() === 'am' ? 'am-ET' : undefined,
          { month: 'short', year: '2-digit' },
        );
  }

  attentionCount(key: keyof NeedsAttentionCounts): number {
    return this.attention[key] ?? 0;
  }

  formatAction(action: string): string {
    return this.actionLabel(action);
  }

  activityChurch(activity: PlatformAuditLog): string {
    return (
      activity.churchName ||
      activity.church_name ||
      this.i18n.t('platform.shared.platformWide')
    );
  }

  activityDate(activity: PlatformAuditLog): string | undefined {
    return activity.createdAt || activity.created_at;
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

  openChurch(church: PlatformChurch): void {
    void this.router.navigate(['/platform-admin/churches', church.id]);
  }

  registerChurch(): void {
    void this.router.navigate(['/platform-admin/churches/new']);
  }
}
