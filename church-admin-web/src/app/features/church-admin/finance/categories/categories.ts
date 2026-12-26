import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/service/auth.service';
import { LanguageService } from '../../../../core/i18n/language.service';
import {
  FinanceService,
  FinanceCategory,
  CreateCategoryRequest,
  UpdateCategoryRequest,
} from '../../../../core/service/finance.service';

@Component({
  selector: 'app-finance-categories',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './categories.html',
  styleUrl: './categories.scss',
})
export class Categories implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';
  categories: FinanceCategory[] = [];

  loading = false;
  saving = false;

  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';
  successMessageKey = '';

  searchTerm = '';
  statusFilter = 'all';

  showForm = false;
  editingCategory: FinanceCategory | null = null;

  form = {
    name: '',
    description: '',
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
    this.loadCategories();
  }

  loadCategories(): void {
    this.loading = true;
    this.clearError();
    this.cdr.markForCheck();

    this.financeService.getCategories(this.churchId).subscribe({
      next: (response) => {
        this.categories = response.data || [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.setError(error, 'finance.categories.loadFailed');
        this.cdr.markForCheck();
      },
    });
  }

  get filteredCategories(): FinanceCategory[] {
    const search = this.searchTerm.trim().toLowerCase();

    return this.categories.filter((category) => {
      const matchesSearch =
        !search ||
        category.name.toLowerCase().includes(search) ||
        (category.description || '').toLowerCase().includes(search);

      const matchesStatus =
        this.statusFilter === 'all' ||
        (this.statusFilter === 'active' && category.is_active) ||
        (this.statusFilter === 'inactive' && !category.is_active);

      return matchesSearch && matchesStatus;
    });
  }

  get activeCount(): number {
    return this.categories.filter((item) => item.is_active).length;
  }

  get inactiveCount(): number {
    return this.categories.filter((item) => !item.is_active).length;
  }

  openCreateForm(): void {
    this.editingCategory = null;
    this.form = { name: '', description: '' };
    this.clearError();
    this.showForm = true;
  }

  openEditForm(category: FinanceCategory): void {
    this.editingCategory = category;
    this.form = {
      name: category.name,
      description: category.description || '',
    };
    this.clearError();
    this.showForm = true;
  }

  closeForm(): void {
    this.showForm = false;
    this.editingCategory = null;
    this.form = { name: '', description: '' };
  }

  saveCategory(): void {
    const name = this.form.name.trim();

    if (name.length < 2 || name.length > 100) {
      this.setLocalError('finance.categories.nameLength');
      return;
    }

    if (this.form.description.trim().length > 1000) {
      this.setLocalError('finance.categories.descriptionTooLong');
      return;
    }

    this.saving = true;
    this.clearError();

    if (this.editingCategory) {
      const payload: UpdateCategoryRequest = {
        name,
        description: this.form.description.trim() || null,
      };

      this.financeService
        .updateCategory(
          this.churchId,
          this.editingCategory.id,
          payload
          
        )
        .subscribe({
          next: (response) => {
            this.saving = false;
            this.showForm = false;
            this.setSuccess(response.message, 'finance.categories.updated');
            this.cdr.markForCheck();
            this.loadCategories();
          },
          error: (error) => {
            this.saving = false;
            this.setError(error, 'finance.categories.updateFailed');
            this.cdr.markForCheck();
          },
        });

      return;
    }

    const payload: CreateCategoryRequest = {
      name,
      description: this.form.description.trim() || null,
    };

    this.financeService
      .createCategory(this.churchId, payload)
      .subscribe({
        next: (response) => {
          this.saving = false;
          this.showForm = false;
          this.setSuccess(response.message, 'finance.categories.created');
          this.cdr.markForCheck();
          this.loadCategories();
        },
        error: (error) => {
          this.saving = false;
          this.setError(error, 'finance.categories.createFailed');
          this.cdr.markForCheck();
        },
      });
  }

  toggleCategory(category: FinanceCategory): void {
    const nextState = !category.is_active;

    if (
      !window.confirm(
        this.i18n.t(
          nextState
            ? 'finance.categories.confirmActivate'
            : 'finance.categories.confirmDeactivate',
          { name: category.name }
        )
      )
    ) {
      return;
    }

    this.clearError();
    this.clearSuccess();

    this.financeService
      .updateCategory(this.churchId, category.id, {
        is_active: nextState,
      })
      .subscribe({
        next: (response) => {
          this.setSuccess(
            response.message,
            nextState
              ? 'finance.categories.activated'
              : 'finance.categories.deactivated'
          );
          this.cdr.markForCheck();
          this.loadCategories();
        },
        error: (error) => {
          this.setError(
            error,
            nextState
              ? 'finance.categories.activateFailed'
              : 'finance.categories.deactivateFailed'
          );
          this.cdr.markForCheck();
        },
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
