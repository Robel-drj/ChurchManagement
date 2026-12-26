import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  PlatformService,
  PlatformChurch,
  SubscriptionPlan,
  ChurchSubscription,
  SubscriptionInvoice,
  SubscriptionStatus,
  InvoiceStatus,
  listItems,
} from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

type Tab = 'subscriptions' | 'plans' | 'invoices';

@Component({
  selector: 'app-subscriptions',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './subscriptions.html',
  styleUrls: ['../shared/platform-page.scss', './subscriptions.scss'],
})
export class Subscriptions implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);

  tab: Tab = 'subscriptions';

  churches: PlatformChurch[] = [];
  plans: SubscriptionPlan[] = [];
  subscriptions: ChurchSubscription[] = [];
  invoices: SubscriptionInvoice[] = [];

  // Filters
  subscriptionSearch = '';
  subscriptionStatus = '';
  subscriptionChurchId = '';
  invoiceSearch = '';
  invoiceStatus = '';
  invoiceChurchId = '';

  // Plan form (create or edit)
  editingPlanId: string | null = null;
  planForm = {
    name: '',
    description: '',
    price: 0,
    currency: 'ETB',
    billingPeriod: 'monthly',
    trialDays: 0,
    isActive: true,
  };

  // Assign / change subscription form
  editingSubscriptionId: string | null = null;
  subscriptionForm = {
    churchId: '',
    planId: '',
    status: 'trial' as SubscriptionStatus,
    startsAt: '',
    endsAt: '',
    renewalAt: '',
    trialEndsAt: '',
    notes: '',
  };

  // Invoice form
  invoiceForm = {
    subscriptionId: '',
    invoiceNumber: '',
    amount: null as number | null,
    currency: 'ETB',
    dueAt: '',
    notes: '',
  };

  loading = false;
  saving = false;
  busyId: string | null = null;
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
    const params = this.route.snapshot.queryParamMap;
    const churchId = params.get('churchId') ?? '';
    if (churchId) {
      this.subscriptionChurchId = churchId;
      this.invoiceChurchId = churchId;
      this.subscriptionForm.churchId = churchId;
    }
    const attention = params.get('attention');
    if (attention === 'subscription-overdue') this.subscriptionStatus = 'past_due';
    const status = params.get('status');
    if (status) this.subscriptionStatus = status;
    this.loadAll();
  }

  loadAll(): void {
    this.loadChurches();
    this.loadPlans();
    this.loadSubscriptions();
    this.loadInvoices();
  }

  private fail(error: { error?: { message?: string } }, fallback: string): void {
    this.loading = false;
    this.saving = false;
    this.busyId = null;
    this.errorMessage = error.error?.message || fallback;
    this.cdr.markForCheck();
  }

  loadChurches(): void {
    this.platformService.getChurches('', '', 100, 0).subscribe({
      next: (response) => {
        this.churches = response.data ?? [];
        this.cdr.markForCheck();
      },
      error: () => undefined,
    });
  }

  loadPlans(): void {
    this.platformService.getSubscriptionPlans().subscribe({
      next: (response) => {
        this.plans = listItems(response.data);
        this.cdr.markForCheck();
      },
      error: (error) => this.fail(error, this.i18n.t('platform.subscriptions.unableLoadPlans')),
    });
  }

  loadSubscriptions(): void {
    this.loading = true;
    this.platformService
      .getSubscriptions({
        search: this.subscriptionSearch.trim(),
        status: this.subscriptionStatus,
        churchId: this.subscriptionChurchId,
        limit: 100,
        offset: 0,
      })
      .subscribe({
        next: (response) => {
          this.subscriptions = listItems(response.data);
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (error) => this.fail(error, this.i18n.t('platform.subscriptions.unableLoadSubscriptions')),
      });
  }

  loadInvoices(): void {
    this.platformService
      .getInvoices({
        search: this.invoiceSearch.trim(),
        status: this.invoiceStatus,
        churchId: this.invoiceChurchId,
        limit: 100,
        offset: 0,
      })
      .subscribe({
        next: (response) => {
          this.invoices = listItems(response.data);
          this.cdr.markForCheck();
        },
        error: (error) => this.fail(error, this.i18n.t('platform.subscriptions.unableLoadInvoices')),
      });
  }

  // -- Plans ----------------------------------------------------------------

  editPlan(plan: SubscriptionPlan): void {
    this.editingPlanId = plan.id;
    this.planForm = {
      name: plan.name,
      description: plan.description ?? '',
      price: Number(plan.price) || 0,
      currency: plan.currency || 'ETB',
      billingPeriod: plan.billing_period,
      trialDays: plan.trial_days || 0,
      isActive: plan.is_active,
    };
    this.tab = 'plans';
  }

  cancelPlanEdit(): void {
    this.editingPlanId = null;
    this.planForm = {
      name: '',
      description: '',
      price: 0,
      currency: 'ETB',
      billingPeriod: 'monthly',
      trialDays: 0,
      isActive: true,
    };
  }

  savePlan(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    if (this.planForm.name.trim().length < 2) {
      this.setErrorKey('platform.subscriptions.enterPlanName');
      return;
    }
    if (this.planForm.price === null || this.planForm.price < 0) {
      this.setErrorKey('platform.subscriptions.priceNegative');
      return;
    }
    const payload = {
      name: this.planForm.name.trim(),
      description: this.planForm.description.trim(),
      price: Number(this.planForm.price),
      currency: this.planForm.currency.trim().toUpperCase() || 'ETB',
      billingPeriod: this.planForm.billingPeriod,
      trialDays: Number(this.planForm.trialDays) || 0,
      isActive: this.planForm.isActive,
    };
    this.saving = true;
    const request = this.editingPlanId
      ? this.platformService.updateSubscriptionPlan(this.editingPlanId, payload)
      : this.platformService.createSubscriptionPlan(payload);
    request.subscribe({
      next: (response) => {
        this.saving = false;
        this.successMessage =
          response.message ||
          (this.editingPlanId
            ? this.i18n.t('platform.subscriptions.planUpdated')
            : this.i18n.t('platform.subscriptions.planCreated'));
        this.cancelPlanEdit();
        this.loadPlans();
        this.cdr.markForCheck();
      },
      error: (error) => this.fail(error, this.i18n.t('platform.subscriptions.unableSavePlan')),
    });
  }

  // -- Subscriptions --------------------------------------------------------

  editSubscription(subscription: ChurchSubscription): void {
    this.editingSubscriptionId = subscription.id;
    this.subscriptionForm = {
      churchId: subscription.church_id,
      planId: subscription.plan_id,
      status: subscription.status,
      startsAt: this.toDateInput(subscription.starts_at),
      endsAt: this.toDateInput(subscription.ends_at),
      renewalAt: this.toDateInput(subscription.renewal_at),
      trialEndsAt: this.toDateInput(subscription.trial_ends_at),
      notes: subscription.notes ?? '',
    };
    this.tab = 'subscriptions';
  }

  cancelSubscriptionEdit(): void {
    this.editingSubscriptionId = null;
    this.subscriptionForm = {
      churchId: '',
      planId: '',
      status: 'trial',
      startsAt: '',
      endsAt: '',
      renewalAt: '',
      trialEndsAt: '',
      notes: '',
    };
  }

  saveSubscription(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    if (!this.editingSubscriptionId && !this.subscriptionForm.churchId) {
      this.setErrorKey('platform.shared.selectChurch');
      return;
    }
    if (!this.subscriptionForm.planId) {
      this.setErrorKey('platform.subscriptions.selectPlan');
      return;
    }
    const dates = {
      startsAt: this.toIso(this.subscriptionForm.startsAt),
      endsAt: this.toIso(this.subscriptionForm.endsAt),
      renewalAt: this.toIso(this.subscriptionForm.renewalAt),
      trialEndsAt: this.toIso(this.subscriptionForm.trialEndsAt),
    };
    this.saving = true;
    const request = this.editingSubscriptionId
      ? this.platformService.updateSubscription(this.editingSubscriptionId, {
          planId: this.subscriptionForm.planId,
          status: this.subscriptionForm.status,
          ...dates,
          notes: this.subscriptionForm.notes.trim(),
        })
      : this.platformService.assignSubscription({
          churchId: this.subscriptionForm.churchId,
          planId: this.subscriptionForm.planId,
          status: this.subscriptionForm.status,
          ...dates,
          notes: this.subscriptionForm.notes.trim() || undefined,
        });
    request.subscribe({
      next: (response) => {
        this.saving = false;
        this.successMessage =
          response.message ||
          (this.editingSubscriptionId
            ? this.i18n.t('platform.subscriptions.subscriptionUpdated')
            : this.i18n.t('platform.subscriptions.subscriptionAssigned'));
        this.cancelSubscriptionEdit();
        this.loadSubscriptions();
        this.cdr.markForCheck();
      },
      error: (error) => this.fail(error, this.i18n.t('platform.subscriptions.unableSaveSubscription')),
    });
  }

  // -- Invoices -------------------------------------------------------------

  createInvoice(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    if (!this.invoiceForm.subscriptionId) {
      this.setErrorKey('platform.subscriptions.selectSubscriptionToInvoice');
      return;
    }
    if (this.invoiceForm.amount !== null && this.invoiceForm.amount < 0) {
      this.setErrorKey('platform.subscriptions.amountNegative');
      return;
    }
    const subscription = this.subscriptions.find(
      (item) => item.id === this.invoiceForm.subscriptionId,
    );
    this.saving = true;
    this.platformService
      .createInvoice({
        subscriptionId: this.invoiceForm.subscriptionId,
        churchId: subscription?.church_id,
        invoiceNumber: this.invoiceForm.invoiceNumber.trim() || undefined,
        amount:
          this.invoiceForm.amount === null
            ? undefined
            : Number(this.invoiceForm.amount),
        currency: this.invoiceForm.currency.trim().toUpperCase() || 'ETB',
        dueAt: this.toIso(this.invoiceForm.dueAt),
        notes: this.invoiceForm.notes.trim() || undefined,
      })
      .subscribe({
        next: (response) => {
          this.saving = false;
          this.successMessage =
          response.message ||
          this.i18n.t('platform.subscriptions.invoiceCreated');
          this.invoiceForm = {
            subscriptionId: '',
            invoiceNumber: '',
            amount: null,
            currency: 'ETB',
            dueAt: '',
            notes: '',
          };
          this.loadInvoices();
          this.cdr.markForCheck();
        },
        error: (error) => this.fail(error, this.i18n.t('platform.subscriptions.unableCreateInvoice')),
      });
  }

  generateInvoice(subscription: ChurchSubscription): void {
    if (
      !window.confirm(
        this.i18n.t('platform.subscriptions.generateInvoiceConfirm', {
          church:
            subscription.church_name ||
            this.i18n.t('platform.subscriptions.thisChurch'),
          plan:
            subscription.plan_name ||
            this.i18n.t('platform.subscriptions.planFallback'),
        }),
      )
    ) {
      return;
    }
    this.busyId = subscription.id;
    this.platformService
      .createInvoice({
        subscriptionId: subscription.id,
        churchId: subscription.church_id,
        currency: subscription.currency || 'ETB',
      })
      .subscribe({
        next: (response) => {
          this.busyId = null;
          this.successMessage =
          response.message ||
          this.i18n.t('platform.subscriptions.invoiceGenerated');
          this.loadInvoices();
          this.tab = 'invoices';
          this.cdr.markForCheck();
        },
        error: (error) => this.fail(error, this.i18n.t('platform.subscriptions.unableGenerateInvoice')),
      });
  }

  setInvoiceStatus(invoice: SubscriptionInvoice, status: InvoiceStatus): void {
    const label = this.i18n.t(
      status === 'paid'
        ? 'platform.subscriptions.markPaidLabel'
        : status === 'void'
          ? 'platform.subscriptions.voidLabel'
          : 'platform.subscriptions.markUnpaidLabel',
    );
    if (
      !window.confirm(
        this.i18n.t('platform.subscriptions.invoiceStatusConfirm', {
          label,
          number: invoice.invoice_number,
        }),
      )
    ) {
      return;
    }
    this.busyId = invoice.id;
    this.platformService.updateInvoiceStatus(invoice.id, status).subscribe({
      next: (response) => {
        this.busyId = null;
        this.successMessage =
          response.message ||
          this.i18n.t('platform.subscriptions.invoiceUpdated');
        this.loadInvoices();
        this.cdr.markForCheck();
      },
      error: (error) => this.fail(error, this.i18n.t('platform.subscriptions.unableUpdateInvoice')),
    });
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

  periodLabel(period: string | null | undefined): string {
    const keys: Record<string, string> = {
      monthly: 'platform.shared.badgeMonthly',
      quarterly: 'platform.shared.badgeQuarterly',
      yearly: 'platform.shared.badgeYearly',
    };
    const key = period ? keys[period] : undefined;
    return key ? this.i18n.t(key) : (period ?? '');
  }

  subscriptionLabel(subscription: ChurchSubscription): string {
    return `${subscription.church_name || subscription.church_id} — ${
      subscription.plan_name ||
      this.i18n.t('platform.subscriptions.planFallbackTitle')
    } (${this.statusLabel(subscription.effective_status || subscription.status)})`;
  }

  private toDateInput(value: string | null): string {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  }

  private toIso(value: string): string | null {
    return value ? new Date(`${value}T00:00:00`).toISOString() : null;
  }
}
