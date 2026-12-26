import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NotificationService, ChurchNotification, NotificationType, NotificationTarget, CreateNotificationRequest } from '../../../core/service/notification.service';
import { AuthService } from '../../../core/service/auth.service';
import { ChurchMember, MemberService } from '../../../core/service/member.service';
import { LanguageService } from '../../../core/i18n/language.service';
@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './notifications.html',
  styleUrl: './notifications.scss',
})
export class Notifications implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';

  notifications: ChurchNotification[] = [];

  loading = false;
  saving = false;
  cancelling = false;
  // Local messages are translation keys; server messages pass through.
  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';
  successMessageKey = '';
  successMessageParams: Record<string, string> = {};

  selectedNotification: ChurchNotification | null = null;

  showCreateForm = false;
  showDetails = false;

  page = 1;
  limit = 10;
  total = 0;
  totalPages = 0;

  statusFilter = '';

  // label holds a translation key, resolved with i18n.t in the template.
  notificationTypes: { label: string; value: NotificationType }[] = [
    { label: 'churchAdmin.notifications.general', value: 'general' },
    { label: 'churchAdmin.notifications.announcement', value: 'announcement' },
    { label: 'churchAdmin.notifications.eventType', value: 'event' },
    { label: 'churchAdmin.notifications.payment', value: 'payment' }
  ];

  form: CreateNotificationRequest = {
    title: '',
    message: '',
    notification_type: 'general',
    target_type: 'all'
  };

  private readonly memberService = inject(MemberService);
private recipientRequestId = 0;

recipientSearch = '';
recipientResults: ChurchMember[] = [];
selectedRecipients: ChurchMember[] = [];
recipientPage = 1;
recipientTotalPages = 0;
recipientLoading = false;
recipientSearched = false;
recipientError = '';
recipientErrorKey = '';
private submittedRecipientSearch = '';

  constructor(
    private notificationService: NotificationService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.errorMessageKey = 'churchAdmin.shared.selectChurchFirst';
      return;
    }

    this.churchId = membership.churchId;
    this.loadNotifications();
  }

  loadNotifications(): void {
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.cdr.markForCheck();

    this.notificationService.getNotifications(
      this.churchId,
      this.page,
      this.limit,
      this.statusFilter
    ).subscribe({
      next: (response) => {
        this.notifications = response.data ?? [];
        this.total = response.pagination?.total ?? 0;
        this.totalPages = response.pagination?.totalPages ?? 0;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.setErrorMessage(error, 'churchAdmin.notifications.loadFailed');
        this.cdr.markForCheck();
      },
    });
  }

  changeStatusFilter(status: string): void {
    this.statusFilter = status;
    this.page = 1;
    this.loadNotifications();
  }

  previousPage(): void {
    if (this.page > 1) {
      this.page--;
      this.loadNotifications();
    }
  }

  nextPage(): void {
    if (this.page < this.totalPages) {
      this.page++;
      this.loadNotifications();
    }
  }

  openCreateForm(): void {
    this.resetForm();
    this.showCreateForm = true;
    this.showDetails = false;
    this.selectedNotification = null;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
  }

  closeCreateForm(): void {
    this.showCreateForm = false;
    this.resetForm();
  }

  resetForm(): void {
    this.form = {
      title: '',
      message: '',
      notification_type: 'general',
      target_type: 'all'
    };

   this.recipientRequestId++;
this.recipientSearch = '';
this.submittedRecipientSearch = '';
this.recipientResults = [];
this.selectedRecipients = [];
this.recipientPage = 1;
this.recipientTotalPages = 0;
this.recipientLoading = false;
this.recipientSearched = false;
this.recipientError = '';
this.recipientErrorKey = '';
  }
searchRecipients(page = 1): void {
  if (!this.churchId || this.recipientLoading) return;

  if (page === 1) {
    this.submittedRecipientSearch = this.recipientSearch.trim();
  }

  const requestId = ++this.recipientRequestId;
  this.recipientLoading = true;
  this.recipientError = '';
  this.recipientErrorKey = '';

  this.memberService
    .getMembers(this.churchId, page, 20, this.submittedRecipientSearch)
    .subscribe({
      next: ({ data }) => {
        if (requestId !== this.recipientRequestId) return;

        this.recipientResults = data.members.filter(
          member => member.membership_status === 'active'
        );
        this.recipientPage = page;
        this.recipientTotalPages = data.pagination.totalPages;
        this.recipientSearched = true;
        this.recipientLoading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        if (requestId !== this.recipientRequestId) return;

        this.recipientLoading = false;
        this.recipientResults = [];
        this.recipientTotalPages = 0;
        this.recipientError = error?.error?.message ?? '';
        this.recipientErrorKey =
          error?.error?.message != null
            ? ''
            : 'churchAdmin.notifications.recipientLoadFailed';
        this.cdr.markForCheck();
      },
    });
}

isRecipientSelected(member: ChurchMember): boolean {
  return this.selectedRecipients.some(
    selected => selected.membership_id === member.membership_id
  );
}

toggleRecipient(member: ChurchMember): void {
  this.selectedRecipients = this.isRecipientSelected(member)
    ? this.selectedRecipients.filter(
        selected => selected.membership_id !== member.membership_id
      )
    : [...this.selectedRecipients, member];
}
  submitNotification(): void {
    if (this.saving) return;

    const title = this.form.title.trim();
    const message = this.form.message.trim();

    if (title.length < 3 || title.length > 200) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.notifications.titleLength';
      return;
    }

    if (message.length < 3 || message.length > 5000) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.notifications.messageLength';
      return;
    }

    const payload: CreateNotificationRequest = {
      ...this.form,
      title,
      message
    };

    if (payload.target_type === 'selected') {
  if (!this.selectedRecipients.length) {
    this.errorMessage = '';
    this.errorMessageKey = 'churchAdmin.notifications.selectMemberError';
    return;
  }

  payload.membership_ids = this.selectedRecipients.map(
    member => member.membership_id
  );
} else {
  delete payload.membership_ids;
}

    this.saving = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';

    this.notificationService.createNotification(
      this.churchId,
      payload
    ).subscribe({
      next: (response) => {
        this.saving = false;
        this.showCreateForm = false;
        this.resetForm();
        this.page = 1;

        this.successMessage = '';
        this.successMessageKey = 'churchAdmin.notifications.sentSuccess';
        this.successMessageParams = {
          count: '' + response.data.recipient_count,
        };

        this.cdr.markForCheck();
        this.loadNotifications();
      },
      error: (error) => {
        this.saving = false;
        this.setErrorMessage(error, 'churchAdmin.notifications.sendFailed');
        this.cdr.markForCheck();
      },
    });
  }

  openDetails(notification: ChurchNotification): void {
    this.selectedNotification = notification;
    this.showDetails = true;
    this.showCreateForm = false;
  }

  closeDetails(): void {
    this.showDetails = false;
    this.selectedNotification = null;
  }

  cancelNotification(notification: ChurchNotification): void {
    if (notification.status !== 'sent' || this.cancelling) {
      return;
    }

    const confirmed = window.confirm(
      this.i18n.t('churchAdmin.notifications.cancelConfirm', {
        title: notification.title,
      })
    );

    if (!confirmed) return;

    this.cancelling = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';

    this.notificationService.cancelNotification(
      this.churchId,
      notification.id
    ).subscribe({
      next: () => {
        this.cancelling = false;
        this.showDetails = false;
        this.selectedNotification = null;
        this.successMessage = '';
        this.successMessageKey = 'churchAdmin.notifications.cancelledSuccess';
        this.cdr.markForCheck();
        this.loadNotifications();
      },
      error: (error) => {
        this.cancelling = false;
        this.setErrorMessage(error, 'churchAdmin.notifications.cancelFailed');
        this.cdr.markForCheck();
      },
    });
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'sent':
        return 'status-sent';
      case 'cancelled':
        return 'status-cancelled';
      default:
        return 'status-default';
    }
  }

  getTypeLabel(type: string): string {
    const keys: Record<string, string> = {
      general: 'churchAdmin.notifications.general',
      announcement: 'churchAdmin.notifications.announcement',
      event: 'churchAdmin.notifications.eventType',
      payment: 'churchAdmin.notifications.payment',
    };
    const key = keys[type];
    return key
      ? this.i18n.t(key)
      : type.charAt(0).toUpperCase() + type.slice(1);
  }

  statusLabel(status: string): string {
    const keys: Record<string, string> = {
      sent: 'churchAdmin.shared.statusSent',
      cancelled: 'churchAdmin.shared.statusCancelled',
    };
    const key = keys[status];
    return key ? this.i18n.t(key) : status;
  }

  private setErrorMessage(error: any, fallbackKey: string): void {
    this.errorMessage = error?.error?.message ?? '';
    this.errorMessageKey =
      error?.error?.message != null ? '' : fallbackKey;
  }

  trackByNotification(
    index: number,
    notification: ChurchNotification
  ): string {
    return notification.id;
  }
}
