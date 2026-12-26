import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

import { AuthService } from '../../../../core/service/auth.service';
import { LanguageService } from '../../../../core/i18n/language.service';

import {
  FinanceService,
  ContributionMemberOption,
  Contribution,
  ContributionDetails,
  FinanceCategory,
  FinancePaymentMethod,
  ContributionStatus,
  CreateContributionRequest,
  UpdateContributionRequest,
} from '../../../../core/service/finance.service';

@Component({
  selector: 'app-contributions',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './contributions.html',
  styleUrl: './contributions.scss',
})
export class Contributions implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);

  churchId = '';

  contributions: Contribution[] = [];
  members: ContributionMemberOption[] = [];
  categories: FinanceCategory[] = [];
  paymentMethods: FinancePaymentMethod[] = [];

  selectedContribution: ContributionDetails | null = null;

  loading = false;
  loadingOptions = false;
  detailsLoading = false;
  saving = false;

  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';
  successMessageKey = '';

  searchTerm = '';
  statusFilter = '';
  categoryFilter = '';
  paymentMethodFilter = '';
  dateFrom = '';
  dateTo = '';

  currentPage = 1;
  pageSize = 20;
  total = 0;
  totalPages = 0;

  showCreateForm = false;
  showDetailsModal = false;
  showEditForm = false;

  createData = {
    membership_id: '',
    category_id: '',
    payment_method_id: '',
    amount: 0,
    payment_status: 'confirmed' as 'pending' | 'confirmed',
    transaction_reference: '',
    contribution_date: '',
    notes: '',
  };

  editData = {
    payment_status: '' as '' | 'confirmed' | 'rejected',
    transaction_reference: '',
    notes: '',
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

    this.loadOptions();
    this.loadContributions();

    if (this.route.snapshot.queryParamMap.get('action') === 'record') {
      this.openCreateForm();
    }
  }

  loadOptions(): void {
    this.loadingOptions = true;

    let completed = 0;

    const finish = (): void => {
      completed++;

      if (completed === 3) {
        this.loadingOptions = false;
      }

      this.cdr.markForCheck();
    };

    this.financeService.getContributionMembers(this.churchId).subscribe({
      next: (response) => {
        this.members = response.data;
        finish();
      },
      error: (error) => {
        this.setError(error, 'finance.contributions.loadMembersFailed');
        finish();
      },
    });

    this.financeService.getCategories(this.churchId).subscribe({
      next: (response) => {
        this.categories = response.data.filter((item) => item.is_active);
        finish();
      },
      error: (error) => {
        this.setError(error, 'finance.contributions.loadCategoriesFailed');
        finish();
      },
    });

    this.financeService.getPaymentMethods(this.churchId).subscribe({
      next: (response) => {
        this.paymentMethods = response.data.filter((item) => item.is_active);
        finish();
      },
      error: (error) => {
        this.setError(error, 'finance.contributions.loadPaymentMethodsFailed');
        finish();
      },
    });
  }

  loadContributions(): void {
    this.loading = true;
    this.clearError();

    this.financeService
      .getContributions(this.churchId, {
        page: this.currentPage,
        limit: this.pageSize,
        search: this.searchTerm.trim(),
        payment_status: this.statusFilter,
        category_id: this.categoryFilter,
        payment_method_id: this.paymentMethodFilter,
        date_from: this.dateFrom,
        date_to: this.dateTo,
      })
      .subscribe({
        next: (response) => {
          this.contributions = response.data || [];
          this.total = response.pagination.total;
          this.totalPages = response.pagination.total_pages;
          this.currentPage = response.pagination.page;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loading = false;
          this.setError(error, 'finance.contributions.loadFailed');
          this.cdr.markForCheck();
        },
      });
  }

  applyFilters(): void {
    this.currentPage = 1;
    this.loadContributions();
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.statusFilter = '';
    this.categoryFilter = '';
    this.paymentMethodFilter = '';
    this.dateFrom = '';
    this.dateTo = '';
    this.currentPage = 1;
    this.loadContributions();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) {
      return;
    }

    this.currentPage = page;
    this.loadContributions();
  }

  getPageNumbers(): number[] {
    return Array.from({ length: this.totalPages }, (_, index) => index + 1);
  }

  openCreateForm(): void {
    this.resetCreateForm();
    this.clearError();
    this.clearSuccess();
    this.showCreateForm = true;
  }

  closeCreateForm(): void {
    this.showCreateForm = false;
    this.resetCreateForm();
  }

  resetCreateForm(): void {
    this.createData = {
      membership_id: '',
      category_id: '',
      payment_method_id: '',
      amount: 0,
      payment_status: 'confirmed',
      transaction_reference: '',
      contribution_date: '',
      notes: '',
    };
  }

  createContribution(): void {
    if (
      !this.createData.membership_id ||
      !this.createData.category_id ||
      !this.createData.payment_method_id
    ) {
      this.setLocalError('finance.contributions.selectMemberCategoryMethod');
      return;
    }

    if (
      !Number.isFinite(Number(this.createData.amount)) ||
      Number(this.createData.amount) <= 0
    ) {
      this.setLocalError('finance.contributions.amountGreaterThanZero');
      return;
    }

    const payload: CreateContributionRequest = {
      membership_id: this.createData.membership_id,
      category_id: this.createData.category_id,
      payment_method_id: this.createData.payment_method_id,
      amount: Number(this.createData.amount),
      payment_status: this.createData.payment_status,
      ...(this.createData.transaction_reference.trim()
        ? {
            transaction_reference:
              this.createData.transaction_reference.trim(),
          }
        : {}),
      ...(this.createData.contribution_date
        ? {
            contribution_date: new Date(
              this.createData.contribution_date
            ).toISOString(),
          }
        : {}),
      ...(this.createData.notes.trim()
        ? { notes: this.createData.notes.trim() }
        : {}),
    };

    this.saving = true;
    this.clearError();

    this.financeService
      .createContribution(this.churchId, payload)
      .subscribe({
        next: (response) => {
          this.saving = false;
          this.showCreateForm = false;
          this.resetCreateForm();

          this.setSuccess(response.message, 'finance.contributions.recorded');

          this.currentPage = 1;
          this.cdr.markForCheck();
          this.loadContributions();
        },
        error: (error) => {
          this.saving = false;
          this.setError(error, 'finance.contributions.recordFailed');
          this.cdr.markForCheck();
        },
      });
  }

  openDetails(contribution: Contribution): void {
    this.selectedContribution = null;
    this.showDetailsModal = true;
    this.detailsLoading = true;
    this.clearError();

    this.financeService
      .getContribution(this.churchId, contribution.id)
      .subscribe({
        next: (response) => {
          this.selectedContribution = response.data;
          this.detailsLoading = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.detailsLoading = false;
          this.setError(error, 'finance.contributions.detailsLoadFailed');
          this.cdr.markForCheck();
        },
      });
  }

  closeDetails(): void {
    this.showDetailsModal = false;
    this.showEditForm = false;
    this.selectedContribution = null;
  }

  openEditForm(): void {
    if (!this.selectedContribution) return;

    this.editData = {
      payment_status: '',
      transaction_reference:
        this.selectedContribution.transaction_reference || '',
      notes: this.selectedContribution.notes || '',
    };

    this.showEditForm = true;
  }

  closeEditForm(): void {
    this.showEditForm = false;
  }

  updateContribution(): void {
    if (!this.selectedContribution) return;

    const payload: UpdateContributionRequest = {
      ...(this.editData.payment_status
        ? { payment_status: this.editData.payment_status }
        : {}),
      transaction_reference:
        this.editData.transaction_reference.trim() || null,
      notes: this.editData.notes.trim() || null,
    };

    this.saving = true;
    this.clearError();

    this.financeService
      .updateContribution(
        this.churchId,
        this.selectedContribution.id,
        payload
      )
      .subscribe({
        next: (response) => {
          this.saving = false;
          this.showEditForm = false;
          this.setSuccess(response.message, 'finance.contributions.updated');

          this.cdr.markForCheck();
          this.openDetails(this.selectedContribution!);
          this.loadContributions();
        },
        error: (error) => {
          this.saving = false;
          this.setError(error, 'finance.contributions.updateFailed');
          this.cdr.markForCheck();
        },
      });
  }

  getStatusClass(status: string): string {
    return `status-${status}`;
  }

  formatStatus(status: string): string {
    const keys: Record<string, string> = {
      pending: 'finance.common.pending',
      confirmed: 'finance.common.confirmed',
      rejected: 'finance.common.rejected',
      reversed: 'finance.common.reversed',
      expired: 'finance.common.expired',
      approved: 'finance.common.approved',
    };
    const key = keys[status];
    return key
      ? this.i18n.t(key)
      : status.charAt(0).toUpperCase() + status.slice(1);
  }

  formatAmount(amount: number): string {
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
    const validationIssue = error?.error?.errors?.[0];

    if (validationIssue?.message) {
      const field = Array.isArray(validationIssue.path)
        ? validationIssue.path.join('.')
        : '';

      return field
        ? `${field.replaceAll('_', ' ')}: ${validationIssue.message}`
        : validationIssue.message;
    }

    return (
      error?.error?.message ||
      error?.error?.error?.message ||
      error?.message ||
      ''
    );
  }
}
