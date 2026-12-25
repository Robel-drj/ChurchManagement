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

@Component({
  selector: 'app-announcements',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './announcements.html',
  styleUrls: ['../shared/platform-page.scss', './announcements.scss'],
})
export class Announcements implements OnInit {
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
            error.error?.message || 'Unable to load announcements.';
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
    this.successMessage = '';
    if (this.form.title.trim().length < 2) {
      this.errorMessage = 'Please enter an announcement title.';
      return;
    }
    if (!this.form.body.trim()) {
      this.errorMessage = 'Please enter the announcement message.';
      return;
    }
    if (this.form.targetType === 'selected' && this.selectedChurchIds.size === 0) {
      this.errorMessage = 'Select at least one church, or target all churches.';
      return;
    }
    if (
      this.form.startsAt &&
      this.form.endsAt &&
      new Date(this.form.endsAt) <= new Date(this.form.startsAt)
    ) {
      this.errorMessage = 'The end time must be after the start time.';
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
            response.message || 'Announcement created successfully.';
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
            error.error?.message || 'Unable to create announcement.';
          this.cdr.markForCheck();
        },
      });
  }

  archiveAnnouncement(announcement: PlatformAnnouncement): void {
    if (
      !window.confirm(
        `Archive the announcement "${announcement.title}"? Churches will no longer see it.`,
      )
    ) {
      return;
    }
    this.errorMessage = '';
    this.successMessage = '';
    this.archivingId = announcement.id;
    this.platformService.archiveAnnouncement(announcement.id).subscribe({
      next: (response) => {
        this.archivingId = null;
        this.successMessage = response.message || 'Announcement archived.';
        this.loadAnnouncements();
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.archivingId = null;
        this.errorMessage =
          error.error?.message || 'Unable to archive announcement.';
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

  targetLabel(announcement: PlatformAnnouncement): string {
    if (announcement.target_type === 'all') return 'All churches';
    const targets = announcement.targetChurches ?? [];
    if (targets.length === 0) return 'Selected churches';
    return targets.map((church) => church.church_name).join(', ');
  }
}
