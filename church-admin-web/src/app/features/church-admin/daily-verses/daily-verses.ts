import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  DailyVerse,
  DailyVerseRequest,
  DailyVerseService,
} from '../../../core/service/daily-verse.service';
import { AuthService } from '../../../core/service/auth.service';

@Component({
  selector: 'app-daily-verses',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './daily-verses.html',
  styleUrl: './daily-verses.scss',
})
export class DailyVerses implements OnInit {
  private readonly cdr = inject(ChangeDetectorRef);

  churchId = '';

  verses: DailyVerse[] = [];

  loading = false;
  saving = false;
  deletingId: string | null = null;

  errorMessage = '';
  successMessage = '';

  showForm = false;
  editing = false;
  editingVerseId: string | null = null;

  form: DailyVerseRequest = {
    verseDate: this.todayValue(),
    amharicText: '',
    englishText: '',
    referenceAmharic: '',
    referenceEnglish: '',
  };

  constructor(
    private dailyVerseService: DailyVerseService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.errorMessage = 'Please select a church first.';
      return;
    }

    this.churchId = membership.churchId;
    this.loadVerses();
  }

  loadVerses(): void {
    this.loading = true;
    this.cdr.markForCheck();

    this.dailyVerseService.getDailyVerses(this.churchId).subscribe({
      next: (response) => {
        this.verses = [...(response.data ?? [])].sort((a, b) =>
          b.verseDate.localeCompare(a.verseDate)
        );
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.errorMessage =
          error?.error?.message ?? 'Failed to load daily verses.';
        this.cdr.markForCheck();
      },
    });
  }

  openCreateForm(): void {
    this.resetForm();
    this.editing = false;
    this.editingVerseId = null;
    this.errorMessage = '';
    this.successMessage = '';
    this.showForm = true;
  }

  openEditForm(verse: DailyVerse): void {
    this.editing = true;
    this.editingVerseId = verse.id;
    this.errorMessage = '';
    this.successMessage = '';

    this.form = {
      verseDate: this.toDateValue(verse.verseDate),
      amharicText: verse.amharicText ?? '',
      englishText: verse.englishText ?? '',
      referenceAmharic: verse.referenceAmharic ?? '',
      referenceEnglish: verse.referenceEnglish ?? '',
    };

    this.showForm = true;
  }

  closeForm(): void {
    if (this.saving) {
      return;
    }

    this.showForm = false;
    this.resetForm();
    this.editing = false;
    this.editingVerseId = null;
  }

  resetForm(): void {
    this.form = {
      verseDate: this.todayValue(),
      amharicText: '',
      englishText: '',
      referenceAmharic: '',
      referenceEnglish: '',
    };
  }

  saveVerse(): void {
    if (this.saving) return;

    const payload: DailyVerseRequest = {
      verseDate: this.form.verseDate,
      amharicText: this.form.amharicText.trim(),
      englishText: this.form.englishText.trim(),
      referenceAmharic: this.form.referenceAmharic.trim(),
      referenceEnglish: this.form.referenceEnglish.trim(),
    };

    const validationError = this.validate(payload);

    if (validationError) {
      this.errorMessage = validationError;
      this.successMessage = '';
      return;
    }

    this.saving = true;
    this.errorMessage = '';
    this.successMessage = '';

    const request =
      this.editing && this.editingVerseId
        ? this.dailyVerseService.updateDailyVerse(
            this.churchId,
            this.editingVerseId,
            payload
          )
        : this.dailyVerseService.createDailyVerse(this.churchId, payload);

    const wasEditing = this.editing;

    request.subscribe({
      next: () => {
        this.saving = false;
        this.showForm = false;
        this.resetForm();
        this.editing = false;
        this.editingVerseId = null;
        this.successMessage = wasEditing
          ? 'Daily verse updated successfully.'
          : 'Daily verse saved successfully.';
        this.loadVerses();
      },
      error: (error) => {
        this.saving = false;
        // Keep the form open so the verse can be corrected, for
        // example when the server returns 409 for a duplicate date.
        this.errorMessage =
          error?.error?.message ??
          (this.editing
            ? 'Failed to update daily verse.'
            : 'Failed to save daily verse.');
        this.cdr.markForCheck();
      },
    });
  }

  deleteVerse(verse: DailyVerse): void {
    if (this.deletingId) return;

    const reference =
      verse.referenceEnglish || verse.referenceAmharic || verse.verseDate;

    if (
      !window.confirm(
        `Delete the daily verse for ${this.toDateValue(verse.verseDate)} (${reference}) permanently?`
      )
    ) {
      return;
    }

    this.deletingId = verse.id;
    this.errorMessage = '';
    this.successMessage = '';

    this.dailyVerseService
      .deleteDailyVerse(this.churchId, verse.id)
      .subscribe({
        next: () => {
          this.deletingId = null;
          this.successMessage = 'Daily verse deleted successfully.';
          this.loadVerses();
        },
        error: (error) => {
          this.deletingId = null;
          this.errorMessage =
            error?.error?.message ?? 'Failed to delete daily verse.';
          this.cdr.markForCheck();
        },
      });
  }

  private validate(payload: DailyVerseRequest): string {
    if (!payload.verseDate) {
      return 'Verse date is required.';
    }

    if (!payload.amharicText && !payload.englishText) {
      return 'Enter the verse in Amharic, English, or both.';
    }

    if (payload.amharicText && !payload.referenceAmharic) {
      return 'Enter the Amharic reference for the Amharic verse.';
    }

    if (payload.englishText && !payload.referenceEnglish) {
      return 'Enter the English reference for the English verse.';
    }

    if (!payload.amharicText && payload.referenceAmharic) {
      return 'Enter the Amharic verse text, or remove its reference.';
    }

    if (!payload.englishText && payload.referenceEnglish) {
      return 'Enter the English verse text, or remove its reference.';
    }

    return '';
  }

  isToday(verse: DailyVerse): boolean {
    return this.toDateValue(verse.verseDate) === this.todayValue();
  }

  verseDateValue(verse: DailyVerse): Date {
    const [year, month, day] = this.toDateValue(verse.verseDate)
      .split('-')
      .map(Number);

    return new Date(year, (month ?? 1) - 1, day ?? 1);
  }

  private toDateValue(value: string): string {
    return (value ?? '').slice(0, 10);
  }

  private todayValue(): string {
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');

    return `${today.getFullYear()}-${month}-${day}`;
  }

  trackByVerse(index: number, verse: DailyVerse): string {
    return verse.id;
  }
}
