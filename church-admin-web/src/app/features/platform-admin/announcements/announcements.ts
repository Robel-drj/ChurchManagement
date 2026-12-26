import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  PlatformService,
  PlatformAnnouncement,
  PlatformChurch,
  AnnouncementPriority,
  listItems,
} from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-announcements',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './announcements.html',
  styleUrls: ['../shared/platform-page.scss', './announcements.scss'],
})
export class Announcements implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly cdr = inject(ChangeDetectorRef);

  announcements: PlatformAnnouncement[] = [];
  churches: PlatformChurch[] = [];

  search = '';
  selectedStatus = '';
  selectedPriority = '';

  form = {
    title: '',
    body: '',
    priority: 'normal' as AnnouncementPriority,
    targetType: 'all' as 'all' | 'selected',
    startsAt: '',
    endsAt: '',
  };
  selectedChurchIds = new Set<string>();

  loading = false;
  loadingChurches = false;
  saving = false;
  archivingId: string | null = null;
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
    this.loadAnnouncements();
    this.loadChurches();
  }

  loadAnnouncements(): void {
    this.loading = true;
    // The API filters by stored status (active/archived); scheduled/ended
    // and priority are derived/filtered here.
    const apiStatus =
      this.selectedStatus === 'scheduled' || this.selectedStatus === 'ended'
        ? 'active'
        : this.selectedStatus;
    this.platformService
      .getAnnouncements({
        search: this.search.trim(),
        status: apiStatus,
        limit: 100,
        offset: 0,
      })
      .subscribe({
        next: (response) => {
          this.announcements = listItems(response.data).filter(
            (announcement) =>
              (!this.selectedPriority ||
                announcement.priority === this.selectedPriority) &&
              (!this.selectedStatus ||
                this.displayStatus(announcement) === this.selectedStatus),
          );
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loading = false;
          this.errorMessage =
            error.error?.message ||
            this.i18n.t('platform.announcements.unableLoad');
          this.cdr.markForCheck();
        },
      });
  }

  loadChurches(): void {
    this.loadingChurches = true;
    this.platformService.getChurches('', '', 100, 0).subscribe({
      next: (response) => {
        this.churches = (response.data ?? []).filter(
          (church) => church.status !== 'archived',
        );
        this.loadingChurches = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingChurches = false;
        this.cdr.markForCheck();
      },
    });
  }

  onFilterChange(): void {
    this.loadAnnouncements();
  }

  toggleChurch(churchId: string, checked: boolean): void {
    if (checked) this.selectedChurchIds.add(churchId);
    else this.selectedChurchIds.delete(churchId);
  }

  isChurchSelected(churchId: string): boolean {
    return this.selectedChurchIds.has(churchId);
  }

  createAnnouncement(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    if (this.form.title.trim().length < 2) {
      this.setErrorKey('platform.announcements.enterTitle');
      return;
    }
    if (!this.form.body.trim()) {
      this.setErrorKey('platform.announcements.enterMessage');
      return;
    }
    if (this.form.targetType === 'selected' && this.selectedChurchIds.size === 0) {
      this.setErrorKey('platform.announcements.selectChurchOrAll');
      return;
    }
    if (
      this.form.startsAt &&
      this.form.endsAt &&
      new Date(this.form.endsAt) <= new Date(this.form.startsAt)
    ) {
      this.setErrorKey('platform.announcements.endAfterStart');
      return;
    }

    this.saving = true;
    this.platformService
      .createAnnouncement({
        title: this.form.title.trim(),
        body: this.form.body.trim(),
        priority: this.form.priority,
        targetType: this.form.targetType,
        targetChurchIds:
          this.form.targetType === 'selected'
            ? [...this.selectedChurchIds]
            : undefined,
        startsAt: this.form.startsAt
          ? new Date(this.form.startsAt).toISOString()
          : null,
        endsAt: this.form.endsAt ? new Date(this.form.endsAt).toISOString() : null,
      })
      .subscribe({
        next: (response) => {
          this.saving = false;
          this.successMessage =
            response.message ||
            this.i18n.t('platform.announcements.createdSuccess');
          this.form = {
            title: '',
            body: '',
            priority: 'normal',
            targetType: 'all',
            startsAt: '',
            endsAt: '',
          };
          this.selectedChurchIds.clear();
          this.loadAnnouncements();
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.saving = false;
          this.errorMessage =
            error.error?.message ||
            this.i18n.t('platform.announcements.unableCreate');
          this.cdr.markForCheck();
        },
      });
  }

  archiveAnnouncement(announcement: PlatformAnnouncement): void {
    if (
      !window.confirm(
        this.i18n.t('platform.announcements.archiveConfirm', {
          title: announcement.title,
        }),
      )
    ) {
      return;
    }
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.archivingId = announcement.id;
    this.platformService.archiveAnnouncement(announcement.id).subscribe({
      next: (response) => {
        this.archivingId = null;
        this.successMessage = response.message ||
          this.i18n.t('platform.announcements.archivedSuccess');
        this.loadAnnouncements();
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.archivingId = null;
        this.errorMessage =
          error.error?.message ||
          this.i18n.t('platform.announcements.unableArchive');
        this.cdr.markForCheck();
      },
    });
  }

  displayStatus(announcement: PlatformAnnouncement): string {
    if (announcement.derivedStatus) return announcement.derivedStatus;
    if (announcement.status === 'archived') return 'archived';
    const now = Date.now();
    if (announcement.starts_at && new Date(announcement.starts_at).getTime() > now) {
      return 'scheduled';
    }
    if (announcement.ends_at && new Date(announcement.ends_at).getTime() <= now) {
      return 'ended';
    }
    return 'active';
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

  priorityLabel(priority: string | null | undefined): string {
    const keys: Record<string, string> = {
      low: 'platform.shared.badgeLow',
      normal: 'platform.shared.badgeNormal',
      high: 'platform.shared.badgeHigh',
      urgent: 'platform.shared.badgeUrgent',
    };
    const key = priority ? keys[priority] : undefined;
    return key ? this.i18n.t(key) : (priority ?? '');
  }

  targetLabel(announcement: PlatformAnnouncement): string {
    if (announcement.target_type === 'all')
      return this.i18n.t('platform.announcements.allChurches');
    const targets = announcement.targetChurches ?? [];
    if (targets.length === 0)
      return this.i18n.t('platform.announcements.selectedChurches');
    return targets.map((church) => church.church_name).join(', ');
  }
}
