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
          error.error?.message ?? 'Unable to load dashboard statistics.';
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
          this.errorMessage = error.error?.message ?? 'Unable to load churches.';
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
    if (counts.length < 2) return 'Churches registered this month';
    const current = counts[counts.length - 1];
    const previous = counts[counts.length - 2];
    if (previous === 0) {
      return current === 0
        ? 'Same as last month'
        : `+${current} vs last month`;
    }
    const percent = Math.round(((current - previous) / previous) * 100);
    const sign = percent > 0 ? '+' : '';
    return `${sign}${percent}% vs last month`;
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
      { status: 'active', label: 'Active', count: this.summary.activeChurches, color: '#166534' },
      { status: 'pending', label: 'Pending', count: this.summary.pendingChurches, color: '#9a3412' },
      { status: 'suspended', label: 'Suspended', count: this.summary.suspendedChurches, color: '#991b1b' },
      { status: 'archived', label: 'Archived', count: this.summary.archivedChurches, color: '#374151' },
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
        label: 'Pending churches',
        count: this.attentionCount('pendingChurches'),
        colorClass: 'orange',
        link: '/platform-admin/churches',
        queryParams: { attention: 'pending' },
      },
      {
        label: 'No accepted admin',
        count: this.attentionCount('noAcceptedAdmin'),
        colorClass: 'orange',
        link: '/platform-admin/churches',
        queryParams: { attention: 'no-accepted-admin' },
      },
      {
        label: 'Invitations expiring soon',
        count: this.attentionCount('expiringInvitations'),
        colorClass: 'blue',
        link: '/platform-admin/invitations',
        queryParams: { status: 'expiring-soon' },
      },
      {
        label: 'Expired invitations',
        count: this.attentionCount('expiredInvitations'),
        colorClass: 'red',
        link: '/platform-admin/invitations',
        queryParams: { status: 'expired' },
      },
      {
        label: 'Subscriptions expiring',
        count: this.attentionCount('subscriptionExpiring'),
        colorClass: 'blue',
        link: '/platform-admin/subscriptions',
        queryParams: { attention: 'subscription-expiring' },
      },
      {
        label: 'Subscriptions overdue',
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
      : date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  }

  attentionCount(key: keyof NeedsAttentionCounts): number {
    return this.attention[key] ?? 0;
  }

  formatAction(action: string): string {
    return (action || '')
      .split(/[._]/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  activityChurch(activity: PlatformAuditLog): string {
    return activity.churchName || activity.church_name || 'Platform-wide';
  }

  activityDate(activity: PlatformAuditLog): string | undefined {
    return activity.createdAt || activity.created_at;
  }

  openChurch(church: PlatformChurch): void {
    void this.router.navigate(['/platform-admin/churches', church.id]);
  }

  registerChurch(): void {
    void this.router.navigate(['/platform-admin/churches/new']);
  }
}
