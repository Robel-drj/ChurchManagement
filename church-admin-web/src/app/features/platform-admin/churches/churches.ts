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
  private readonly platformService = inject(PlatformService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);

  churches: PlatformChurch[] = [];
  loading = false;
  errorMessage = '';
  successMessage = '';
  busyId: string | null = null;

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
          this.errorMessage = error.error?.message || 'Unable to load churches.';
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
    if (!window.confirm(`Are you sure you want to ${action} ${church.church_name}?`)) {
      return;
    }
    this.busyId = church.id;
    this.platformService.changeChurchStatus(church.id, newStatus).subscribe({
      next: () => {
        this.busyId = null;
        this.successMessage = `Church ${action === 'activate' ? 'activated' : 'suspended'} successfully.`;
        this.loadChurches();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage = error.error?.message || `Unable to ${action} church.`;
        this.cdr.markForCheck();
      },
    });
  }

  archiveChurch(church: PlatformChurch): void {
    if (church.status === 'archived') return;
    const reason = window.prompt(
      `Archive ${church.church_name}? Enter a reason for archiving:`,
      '',
    );
    if (reason === null) return;
    if (!reason.trim()) {
      this.errorMessage = 'A reason is required to archive a church.';
      return;
    }
    this.busyId = church.id;
    this.platformService.archiveChurch(church.id, reason.trim()).subscribe({
      next: () => {
        this.busyId = null;
        this.successMessage = 'Church archived successfully.';
        this.loadChurches();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage = error.error?.message || 'Unable to archive church.';
        this.cdr.markForCheck();
      },
    });
  }

  restoreChurch(church: PlatformChurch): void {
    if (
      !window.confirm(
        `Restore ${church.church_name} to its previous status (${church.previous_status || 'pending'})?`,
      )
    ) {
      return;
    }
    this.busyId = church.id;
    this.platformService.restoreChurch(church.id).subscribe({
      next: () => {
        this.busyId = null;
        this.successMessage = 'Church restored successfully.';
        this.loadChurches();
      },
      error: (error) => {
        this.busyId = null;
        this.errorMessage = error.error?.message || 'Unable to restore church.';
        this.cdr.markForCheck();
      },
    });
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
