import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EventService, ChurchEvent, EventAction, EventStatus, EventMedia, CreateEventRequest } from '../../../core/service/event.service';
import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-church-events',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './events.html',
  styleUrl: './events.scss',
})
export class Events implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';

  events: ChurchEvent[] = [];
  selectedEvent: ChurchEvent | null = null;

  loading = false;
  saving = false;
  uploading = false;

  // Local messages are translation keys; server messages pass through.
  errorMessage = '';
  errorMessageKey = '';
  errorMessageParams: Record<string, string> = {};
  successMessage = '';
  successMessageKey = '';

  showForm = false;
  showDetails = false;
  editing = false;

  page = 1;
  limit = 10;
  total = 0;
  totalPages = 0;

  search = '';
  statusFilter = '';

  selectedFiles: File[] = [];
  previews: { file: File; url: string; type: string }[] = [];

  form: CreateEventRequest = {
    title: '',
    description: '',
    location: '',
    start_date: '',
    end_date: ''
  };

  editingEventId: string | null = null;

  constructor(
    private eventService: EventService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.errorMessageKey = 'churchAdmin.shared.selectChurchFirst';
      return;
    }

    this.churchId = membership.churchId;
    this.loadEvents();
  }

  loadEvents(): void {
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.cdr.markForCheck();

    this.eventService.getEvents(
      this.churchId,
      this.page,
      this.limit,
      this.search,
      this.statusFilter
    ).subscribe({
      next: (response) => {
        this.events = response.data ?? [];
        this.total = response.pagination?.total ?? 0;
        this.totalPages = response.pagination?.totalPages ?? 0;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.setErrorMessage(error, 'churchAdmin.events.loadFailed');
        this.cdr.markForCheck();
      },
    });
  }

  applyFilters(): void {
    this.page = 1;
    this.loadEvents();
  }

  resetFilters(): void {
    this.search = '';
    this.statusFilter = '';
    this.page = 1;
    this.loadEvents();
  }

  previousPage(): void {
    if (this.page > 1) {
      this.page--;
      this.loadEvents();
    }
  }

  nextPage(): void {
    if (this.page < this.totalPages) {
      this.page++;
      this.loadEvents();
    }
  }

  openCreateForm(): void {
    this.resetForm();
    this.editing = false;
    this.editingEventId = null;
    this.showForm = true;
    this.showDetails = false;
    this.selectedEvent = null;
  }

  openEditForm(event: ChurchEvent): void {
    this.editing = true;
    this.editingEventId = event.id;

    this.form = {
      title: event.title,
      description: event.description ?? '',
      location: event.location ?? '',
      start_date: this.toLocalInput(event.start_date),
      end_date: event.end_date
        ? this.toLocalInput(event.end_date)
        : ''
    };

    this.clearSelectedFiles();
    this.showDetails = false;
    this.showForm = true;
    this.selectedEvent = null;
  }

  toLocalInput(date: string): string {
    const d = new Date(date);

    const offset = d.getTimezoneOffset();
    const local = new Date(d.getTime() - offset * 60000);

    return local.toISOString().slice(0, 16);
  }

  closeForm(): void {
    this.showForm = false;
    this.resetForm();
    this.editing = false;
    this.editingEventId = null;
  }

  resetForm(): void {
    this.form = {
      title: '',
      description: '',
      location: '',
      start_date: '',
      end_date: ''
    };

    this.clearSelectedFiles();
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);

    this.clearSelectedFiles();

    for (const file of files) {
      const validType =
        file.type.startsWith('image/') ||
        file.type.startsWith('video/');

      if (!validType) {
        this.errorMessage = '';
        this.errorMessageKey = 'churchAdmin.events.unsupportedFile';
        this.errorMessageParams = { name: file.name };
        continue;
      }

      this.selectedFiles.push(file);

      this.previews.push({
        file,
        url: URL.createObjectURL(file),
        type: file.type.startsWith('video/') ? 'video' : 'image'
      });
    }

    input.value = '';
  }

  removeSelectedFile(index: number): void {
    const preview = this.previews[index];

    if (preview) {
      URL.revokeObjectURL(preview.url);
      this.previews.splice(index, 1);
      this.selectedFiles.splice(index, 1);
    }
  }

  clearSelectedFiles(): void {
    this.previews.forEach(preview => URL.revokeObjectURL(preview.url));
    this.previews = [];
    this.selectedFiles = [];
  }

  saveEvent(): void {
    if (this.saving) return;

    const title = this.form.title.trim();

    if (title.length < 2) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.events.titleMinLength';
      return;
    }

    if (!this.form.start_date) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.events.startDateRequiredError';
      return;
    }

    if (this.form.end_date && this.form.end_date < this.form.start_date) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.events.endBeforeStart';
      return;
    }

    const payload: CreateEventRequest = {
      title,
      description: this.form.description?.trim() || undefined,
      location: this.form.location?.trim() || undefined,
      start_date: new Date(this.form.start_date).toISOString(),
      end_date: this.form.end_date
        ? new Date(this.form.end_date).toISOString()
        : undefined
    };

    this.saving = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';

    if (this.editing && this.editingEventId) {
      this.eventService.updateEvent(
        this.churchId,
        this.editingEventId,
        payload
      ).subscribe({
        next: (response) => {
          this.finishSave(response.data.id);
        },
        error: (error) => {
          this.saving = false;
          this.setErrorMessage(error, 'churchAdmin.events.updateFailed');
          this.cdr.markForCheck();
        },
      });
    } else {
      this.eventService.createEvent(
        this.churchId,
        payload
      ).subscribe({
        next: (response) => {
          this.finishSave(response.data.id);
        },
        error: (error) => {
          this.saving = false;
          this.setErrorMessage(error, 'churchAdmin.events.createFailed');
          this.cdr.markForCheck();
        },
      });
    }
  }

  finishSave(eventId: string): void {
    if (this.selectedFiles.length > 0) {
      this.uploading = true;
      this.cdr.markForCheck();

      this.eventService.uploadEventMedia(
        this.churchId,
        eventId,
        this.selectedFiles
      ).subscribe({
        next: () => {
          this.uploading = false;
          this.saving = false;
          this.closeForm();
          this.successMessage = '';
          this.successMessageKey = 'churchAdmin.events.savedWithMedia';
          this.loadEvents();
        },
        error: (error) => {
          this.uploading = false;
          this.saving = false;
          this.setErrorMessage(error, 'churchAdmin.events.mediaUploadFailed');
          this.closeForm();
          this.loadEvents();
        },
      });
    } else {
      this.saving = false;
      this.closeForm();
      this.successMessage = '';
      this.successMessageKey = 'churchAdmin.events.saved';
      this.loadEvents();
    }
  }

  openDetails(event: ChurchEvent): void {
    this.eventService.getEvent(this.churchId, event.id).subscribe({
      next: (response) => {
        this.selectedEvent = response.data;
        this.showDetails = true;
        this.showForm = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.setErrorMessage(error, 'churchAdmin.events.detailsFailed');
        this.cdr.markForCheck();
      },
    });
  }

  closeDetails(): void {
    this.showDetails = false;
    this.selectedEvent = null;
  }

  performAction(event: ChurchEvent, action: EventAction): void {
    const confirmKeys: Record<string, string> = {
      publish: 'churchAdmin.events.confirmPublish',
      unpublish: 'churchAdmin.events.confirmUnpublish',
      complete: 'churchAdmin.events.confirmComplete',
      cancel: 'churchAdmin.events.confirmCancel',
    };
    const successKeys: Record<string, string> = {
      publish: 'churchAdmin.events.successPublish',
      unpublish: 'churchAdmin.events.successUnpublish',
      complete: 'churchAdmin.events.successComplete',
      cancel: 'churchAdmin.events.successCancel',
    };
    const failedKeys: Record<string, string> = {
      publish: 'churchAdmin.events.failedPublish',
      unpublish: 'churchAdmin.events.failedUnpublish',
      complete: 'churchAdmin.events.failedComplete',
      cancel: 'churchAdmin.events.failedCancel',
    };

    if (
      !window.confirm(
        this.i18n.t(confirmKeys[action] ?? 'churchAdmin.events.confirmPublish')
      )
    ) {
      return;
    }

    this.eventService.updateEventStatus(
      this.churchId,
      event.id,
      action
    ).subscribe({
      next: () => {
        this.successMessage = '';
        this.successMessageKey = successKeys[action] ?? '';
        this.showDetails = false;
        this.selectedEvent = null;
        this.loadEvents();
      },
      error: (error) => {
        this.setErrorMessage(error, failedKeys[action] ?? 'churchAdmin.events.failedPublish');
        this.cdr.markForCheck();
      },
    });
  }

  deleteEvent(event: ChurchEvent): void {
    if (
      !window.confirm(
        this.i18n.t('churchAdmin.events.deleteConfirm', { title: event.title })
      )
    ) {
      return;
    }

    this.eventService.deleteEvent(
      this.churchId,
      event.id
    ).subscribe({
      next: () => {
        this.successMessage = '';
        this.successMessageKey = 'churchAdmin.events.deleted';
        this.showDetails = false;
        this.selectedEvent = null;
        this.loadEvents();
      },
      error: (error) => {
        this.setErrorMessage(error, 'churchAdmin.events.deleteFailed');
        this.cdr.markForCheck();
      },
    });
  }

  deleteMedia(media: EventMedia): void {
    if (!this.selectedEvent) return;

    if (!window.confirm(this.i18n.t('churchAdmin.events.removeMediaConfirm'))) {
      return;
    }

    this.eventService.deleteEventMedia(
      this.churchId,
      this.selectedEvent.id,
      media.id
    ).subscribe({
      next: (response) => {
        this.selectedEvent = response.data;
        this.cdr.markForCheck();
        this.loadEvents();
      },
      error: (error) => {
        this.setErrorMessage(error, 'churchAdmin.events.removeMediaFailed');
        this.cdr.markForCheck();
      },
    });
  }

  statusLabel(status: string): string {
    const keys: Record<string, string> = {
      draft: 'churchAdmin.shared.statusDraft',
      published: 'churchAdmin.shared.statusPublished',
      cancelled: 'churchAdmin.shared.statusCancelled',
      completed: 'churchAdmin.shared.statusCompleted',
    };
    const key = keys[status];
    return key ? this.i18n.t(key) : status;
  }

  private setErrorMessage(error: any, fallbackKey: string): void {
    this.errorMessage = error?.error?.message ?? '';
    this.errorMessageKey =
      error?.error?.message != null ? '' : fallbackKey;
  }

  getStatusClass(status: EventStatus): string {
    return `status-${status}`;
  }

  trackByEvent(index: number, event: ChurchEvent): string {
    return event.id;
  }

  trackByMedia(index: number, media: EventMedia): string {
    return media.id;
  }
}
