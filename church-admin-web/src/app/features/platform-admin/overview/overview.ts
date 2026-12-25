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

  barHeight(count: number): number {
    return Math.max(3, Math.round(((count || 0) / this.maxRegistrations) * 100));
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
