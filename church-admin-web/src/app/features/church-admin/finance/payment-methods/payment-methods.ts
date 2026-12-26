import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/service/auth.service';
import { LanguageService } from '../../../../core/i18n/language.service';
import {
  FinanceService,
  FinancePaymentMethod,
  CreatePaymentMethodRequest,
  UpdatePaymentMethodRequest,
  SantimPayAccountSettings,
} from '../../../../core/service/finance.service';

@Component({
  selector: 'app-payment-methods',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './payment-methods.html',
  styleUrl: './payment-methods.scss',
})
export class PaymentMethods implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';
  canManageSantimPay = false;
  santimPayAccount: SantimPayAccountSettings | null = null;
  santimPayMerchantId = '';
  santimPayPrivateKey = '';
  santimPaySaving = false;
  santimPayError = '';
  santimPayErrorKey = '';
  santimPayNotice = '';
  santimPayNoticeKey = '';
  paymentMethods: FinancePaymentMethod[] = [];

  loading = false;
  saving = false;

  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';
  successMessageKey = '';

  searchTerm = '';
  showForm = false;
  editingMethod: FinancePaymentMethod | null = null;

  form = {
    method_name: '',
    provider: '',
    account_name: '',
    account_number: '',
    instructions: '',
  };

  constructor(
    private authService: AuthService,
    private financeService: FinanceService,
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.setLocalError('finance.common.noActiveMembership');
      return;
    }
    this.churchId = membership.churchId;
    this.canManageSantimPay = membership.roles.includes('church_admin');
    if (this.canManageSantimPay) {
      this.loadSantimPayAccount();
    }
    this.loadPaymentMethods();
  }

  loadSantimPayAccount(): void {
    this.clearSantimPayError();

    this.financeService.getSantimPayAccount(this.churchId).subscribe({
      next: ({ data }) => {
        this.santimPayAccount = data;
        this.santimPayMerchantId = data.merchantId ?? '';
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.setSantimPayError(error, 'finance.paymentMethods.santimPayLoadFailed');
        this.cdr.markForCheck();
      },
    });
  }

  saveSantimPayAccount(): void {
    if (!this.canManageSantimPay || !this.santimPayAccount || this.santimPaySaving) {
      return;
    }

    const merchantId = this.santimPayMerchantId.trim();
    const privateKey = this.santimPayPrivateKey.trim();
    if (!merchantId || !privateKey) return;

    this.santimPaySaving = true;
    this.santimPayPrivateKey = '';
    this.clearSantimPayError();
    this.clearSantimPayNotice();

    this.financeService.saveSantimPayAccount(this.churchId, { merchantId, privateKey }).subscribe({
      next: ({ data }) => {
        this.santimPayAccount = data;
        this.santimPayMerchantId = data.merchantId ?? '';
        this.santimPaySaving = false;
        this.santimPayNotice = '';
        this.santimPayNoticeKey = 'finance.paymentMethods.santimPaySaved';
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.santimPaySaving = false;
        this.setSantimPayError(error, 'finance.paymentMethods.santimPaySaveFailed');
        this.cdr.markForCheck();
      },
    });
  }

  loadPaymentMethods(): void {
    this.loading = true;
    this.clearError();
    this.cdr.markForCheck();

    this.financeService.getPaymentMethods(this.churchId).subscribe({
      next: (response) => {
        this.paymentMethods = response.data || [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.setError(error, 'finance.paymentMethods.loadFailed');
        this.cdr.markForCheck();
      },
    });
  }

  get filteredMethods(): FinancePaymentMethod[] {
    const search = this.searchTerm.trim().toLowerCase();

    if (!search) return this.paymentMethods;

    return this.paymentMethods.filter((method) =>
      [
        method.method_name,
        method.provider || '',
        method.account_name || '',
        method.account_number || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(search),
    );
  }

  openCreateForm(): void {
    this.editingMethod = null;
    this.resetForm();
    this.clearError();
    this.showForm = true;
  }

  openEditForm(method: FinancePaymentMethod): void {
    this.editingMethod = method;

    this.form = {
      method_name: method.method_name,
      provider: method.provider || '',
      account_name: method.account_name || '',
      account_number: method.account_number || '',
      instructions: method.instructions || '',
    };

    this.clearError();
    this.showForm = true;
  }

  closeForm(): void {
    this.showForm = false;
    this.editingMethod = null;
    this.resetForm();
  }

  resetForm(): void {
    this.form = {
      method_name: '',
      provider: '',
      account_name: '',
      account_number: '',
      instructions: '',
    };
  }

  savePaymentMethod(): void {
    const name = this.form.method_name.trim();

    if (name.length < 2 || name.length > 100) {
      this.setLocalError('finance.paymentMethods.nameLength');
      return;
    }

    if (this.form.provider.length > 150) {
      this.setLocalError('finance.paymentMethods.providerTooLong');
      return;
    }

    if (this.form.account_name.length > 150) {
      this.setLocalError('finance.paymentMethods.accountNameTooLong');
      return;
    }

    if (this.form.account_number.length > 100) {
      this.setLocalError('finance.paymentMethods.accountNumberTooLong');
      return;
    }

    if (this.form.instructions.length > 2000) {
      this.setLocalError('finance.paymentMethods.instructionsTooLong');
      return;
    }

    this.saving = true;
    this.clearError();

    const optionalFields = {
      provider: this.form.provider.trim() || null,
      account_name: this.form.account_name.trim() || null,
      account_number: this.form.account_number.trim() || null,
      instructions: this.form.instructions.trim() || null,
    };

    if (this.editingMethod) {
      const payload: UpdatePaymentMethodRequest = {
        method_name: name,
        ...optionalFields,
      };

      this.financeService
        .updatePaymentMethod(
          this.churchId,
          this.editingMethod.id,

          payload,
        )
        .subscribe({
          next: (response) => {
            this.saving = false;
            this.showForm = false;
            this.setSuccess(response.message, 'finance.paymentMethods.updated');
            this.cdr.markForCheck();
            this.loadPaymentMethods();
          },
          error: (error) => {
            this.saving = false;
            this.setError(error, 'finance.paymentMethods.updateFailed');
            this.cdr.markForCheck();
          },
        });

      return;
    }

    const payload: CreatePaymentMethodRequest = {
      method_name: name,
      ...optionalFields,
    };

    this.financeService.createPaymentMethod(this.churchId, payload).subscribe({
      next: (response) => {
        this.saving = false;
        this.showForm = false;
        this.setSuccess(response.message, 'finance.paymentMethods.created');
        this.cdr.markForCheck();
        this.loadPaymentMethods();
      },
      error: (error) => {
        this.saving = false;
        this.setError(error, 'finance.paymentMethods.createFailed');
        this.cdr.markForCheck();
      },
    });
  }

  deactivateMethod(method: FinancePaymentMethod): void {
    if (
      !window.confirm(
        this.i18n.t('finance.paymentMethods.confirmDeactivate', {
          name: method.method_name,
        })
      )
    ) {
      return;
    }

    this.clearError();
    this.clearSuccess();

    this.financeService
      .updatePaymentMethod(this.churchId, method.id, {
        is_active: false,
      })
      .subscribe({
        next: (response) => {
          this.setSuccess(response.message, 'finance.paymentMethods.deactivated');
          this.cdr.markForCheck();
          this.loadPaymentMethods();
        },
        error: (error) => {
          this.setError(error, 'finance.paymentMethods.deactivateFailed');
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

  private setSantimPayError(error: any, fallbackKey: string): void {
    this.santimPayError = this.serverError(error);
    this.santimPayErrorKey = this.santimPayError ? '' : fallbackKey;
  }

  private clearSantimPayError(): void {
    this.santimPayError = '';
    this.santimPayErrorKey = '';
  }

  private clearSantimPayNotice(): void {
    this.santimPayNotice = '';
    this.santimPayNoticeKey = '';
  }

  private serverError(error: any): string {
    return error?.error?.message || error?.error?.error?.message || error?.message || '';
  }
}
