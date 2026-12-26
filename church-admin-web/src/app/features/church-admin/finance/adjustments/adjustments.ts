import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/service/auth.service';
import { LanguageService } from '../../../../core/i18n/language.service';
import { FinanceService } from '../../../../core/service/finance.service';

import {
  Contribution,
  ContributionAdjustment,
  AdjustmentType,
  CreateAdjustmentRequest,
} from '../../../../core/service/finance.service';

@Component({
  selector: 'app-finance-adjustments',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './adjustments.html',
  styleUrl: './adjustments.scss',
})
export class Adjustments implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';

  adjustments: ContributionAdjustment[] = [];
  contributions: Contribution[] = [];

  loading = false;
  loadingContributions = false;
  saving = false;

  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';
  successMessageKey = '';

  statusFilter = '';
  typeFilter = '';

  currentPage = 1;
  pageSize = 20;
  total = 0;
  totalPages = 0;

  showCreateForm = false;

  createData = {
    contribution_id: '',
    adjustment_type: 'refund' as AdjustmentType,
    amount: 0,
    reason: '',
  };

  constructor(
    private authService: AuthService,
    private financeService: FinanceService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.setLocalError('finance.common.noActiveMembership');
      return;
    }

    this.churchId = membership.churchId;

    this.loadAdjustments();
    this.loadContributions();
  }

  loadAdjustments(): void {
    this.loading = true;
    this.clearError();

    this.financeService
      .getAdjustments(
        this.churchId,
        this.currentPage,
        this.pageSize,
        this.statusFilter,
        this.typeFilter
      )
      .subscribe({
        next: (response) => {
          this.adjustments = response.data.adjustments || [];
          this.total = response.data.pagination.total;
          this.totalPages = response.data.pagination.total_pages;
          this.currentPage = response.data.pagination.page;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loading = false;
          this.setError(error, 'finance.adjustments.loadFailed');
          this.cdr.markForCheck();
        },
      });
  }

  loadContributions(): void {
    this.loadingContributions = true;

    this.financeService
      .getContributions(this.churchId, {
        page: 1,
        limit: 100,
      })
      .subscribe({
        next: (response) => {
          this.contributions = response.data || [];
          this.loadingContributions = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loadingContributions = false;
          this.setError(error, 'finance.adjustments.loadContributionsFailed');
          this.cdr.markForCheck();
        },
      });
  }

  applyFilters(): void {
    this.currentPage = 1;
    this.loadAdjustments();
  }

  clearFilters(): void {
    this.statusFilter = '';
    this.typeFilter = '';
    this.currentPage = 1;
    this.loadAdjustments();
  }

  getPageNumbers(): number[] {
    return Array.from({ length: this.totalPages }, (_, index) => index + 1);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) {
      return;
    }

    this.currentPage = page;
    this.loadAdjustments();
  }

  openCreateForm(): void {
    this.createData = {
      contribution_id: '',
      adjustment_type: 'refund',
      amount: 0,
      reason: '',
    };

    this.clearError();
    this.showCreateForm = true;
  }

  closeCreateForm(): void {
    this.showCreateForm = false;
  }

  get selectedContribution(): Contribution | undefined {
    return this.contributions.find(
      (item) => item.id === this.createData.contribution_id
    );
  }

  createAdjustment(): void {
    if (!this.createData.contribution_id) {
      this.setLocalError('finance.adjustments.selectContribution');
      return;
    }

    if (
      !Number.isFinite(Number(this.createData.amount)) ||
      Number(this.createData.amount) <= 0
    ) {
      this.setLocalError('finance.adjustments.amountGreaterThanZero');
      return;
    }

    if (this.createData.reason.trim().length < 5) {
      this.setLocalError('finance.adjustments.reasonTooShort');
      return;
    }

    if (this.createData.reason.trim().length > 2000) {
      this.setLocalError('finance.adjustments.reasonTooLong');
      return;
    }

    const payload: CreateAdjustmentRequest = {
      contribution_id: this.createData.contribution_id,
      adjustment_type: this.createData.adjustment_type,
      amount: Number(this.createData.amount),
      reason: this.createData.reason.trim(),
    };

    this.saving = true;
    this.clearError();

    this.financeService
      .createAdjustment(this.churchId, payload)
      .subscribe({
        next: (response) => {
          this.saving = false;
          this.showCreateForm = false;
          this.setSuccess(response.message, 'finance.adjustments.submitted');

          this.currentPage = 1;
          this.cdr.markForCheck();
          this.loadAdjustments();
        },
        error: (error) => {
          this.saving = false;
          this.setError(error, 'finance.adjustments.submitFailed');
          this.cdr.markForCheck();
        },
      });
  }

  decideAdjustment(
    adjustment: ContributionAdjustment,
    decision: 'approved' | 'rejected'
  ): void {
    if (adjustment.status !== 'pending') return;

    const confirmKeys = {
      approved: {
        refund: 'finance.adjustments.confirmApprovedRefund',
        reversal: 'finance.adjustments.confirmApprovedReversal',
        correction: 'finance.adjustments.confirmApprovedCorrection',
      },
      rejected: {
        refund: 'finance.adjustments.confirmRejectedRefund',
        reversal: 'finance.adjustments.confirmRejectedReversal',
        correction: 'finance.adjustments.confirmRejectedCorrection',
      },
    } as const;

    const confirmed = window.confirm(
      this.i18n.t(confirmKeys[decision][adjustment.adjustment_type])
    );

    if (!confirmed) return;

    this.clearError();
    this.clearSuccess();

    this.financeService
      .decideAdjustment(this.churchId, adjustment.id, { decision })
      .subscribe({
        next: (response) => {
          this.setSuccess(
            response.message,
            decision === 'approved'
              ? 'finance.adjustments.approvedSuccess'
              : 'finance.adjustments.rejectedSuccess'
          );

          this.cdr.markForCheck();
          this.loadAdjustments();
        },
        error: (error) => {
          this.setError(
            error,
            decision === 'approved'
              ? 'finance.adjustments.approveFailed'
              : 'finance.adjustments.rejectFailed'
          );
          this.cdr.markForCheck();
        },
      });
  }

  formatType(type: string): string {
    const keys: Record<string, string> = {
      refund: 'finance.adjustments.refund',
      reversal: 'finance.adjustments.reversal',
      correction: 'finance.adjustments.correction',
    };
    const key = keys[type];
    return key
      ? this.i18n.t(key)
      : type.charAt(0).toUpperCase() + type.slice(1);
  }

  formatStatus(status: string): string {
    const keys: Record<string, string> = {
      pending: 'finance.common.pending',
      approved: 'finance.common.approved',
      rejected: 'finance.common.rejected',
      confirmed: 'finance.common.confirmed',
      reversed: 'finance.common.reversed',
    };
    const key = keys[status];
    return key
      ? this.i18n.t(key)
      : status.charAt(0).toUpperCase() + status.slice(1);
  }

  currentStatusLabel(status: string): string {
    const keys: Record<string, string> = {
      pending: 'finance.adjustments.currentStatusPending',
      confirmed: 'finance.adjustments.currentStatusConfirmed',
      rejected: 'finance.adjustments.currentStatusRejected',
      reversed: 'finance.adjustments.currentStatusReversed',
    };
    const key = keys[status];
    return key ? this.i18n.t(key) : `Current status: ${status}`;
  }

  getStatusClass(status: string): string {
    return `status-${status}`;
  }

  formatAmount(amount: number | null): string {
    if (amount === null || amount === undefined) return '—';

    return Number(amount).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  // Local messages are translation keys so they follow the language;
  // server messages are shown as the server sent them.
  private setLocalError(key: string): void {
    this.errorMessage = '';
    this.errorMessageKey = key;
  }

  private setError(error: any, fallbackKey: string): void {
    this.errorMessage = this.serverError(error);
    this.errorMessageKey = this.errorMessage ? '' : fallbackKey;
  }

  private setSuccess(message: string | null | undefined, key: string): void {
    this.successMessage = message || '';
    this.successMessageKey = message ? '' : key;
  }

  private clearError(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
  }

  private clearSuccess(): void {
    this.successMessage = '';
    this.successMessageKey = '';
  }

  private serverError(error: any): string {
    return (
      error?.error?.message ||
      error?.error?.error?.message ||
      error?.message ||
      ''
    );
  }
}
