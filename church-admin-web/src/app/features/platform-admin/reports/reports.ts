import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  PlatformService,
  DashboardSummary,
  NeedsAttention,
  ReportKind,
  saveBlob,
} from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reports.html',
  styleUrls: ['../shared/platform-page.scss', './reports.scss'],
})
export class Reports implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly cdr = inject(ChangeDetectorRef);

  summary: DashboardSummary | null = null;
  attention: NeedsAttention | null = null;
  generatedAt = new Date();

  churchStatus = '';
  churchSearch = '';
  invitationStatus = '';
  auditAction = '';
  auditDateFrom = '';
  auditDateTo = '';
  subscriptionStatus = '';
  invoiceStatus = '';

  loadingSummary = false;
  downloading: ReportKind | null = null;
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
    this.loadSummary();
  }

  loadSummary(): void {
    this.loadingSummary = true;
    this.generatedAt = new Date();
    this.platformService.getDashboardSummary().subscribe({
      next: (response) => {
        this.summary = response.data;
        this.loadingSummary = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loadingSummary = false;
        this.errorMessage =
          error.error?.message ||
          this.i18n.t('platform.reports.unableLoadSummary');
        this.cdr.markForCheck();
      },
    });
    this.platformService.getNeedsAttention().subscribe({
      next: (response) => {
        this.attention = response.data;
        this.cdr.markForCheck();
      },
      error: () => undefined,
    });
  }

  download(kind: ReportKind): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    const filters: Record<string, string> = {};
    if (kind === 'churches') {
      if (this.churchStatus) filters['status'] = this.churchStatus;
      if (this.churchSearch.trim()) filters['search'] = this.churchSearch.trim();
    } else if (kind === 'invitations') {
      if (this.invitationStatus) filters['status'] = this.invitationStatus;
    } else if (kind === 'audit-logs') {
      if (this.auditAction) filters['action'] = this.auditAction;
      if (this.auditDateFrom) filters['dateFrom'] = this.auditDateFrom;
      if (this.auditDateTo) filters['dateTo'] = this.auditDateTo;
    } else if (kind === 'subscriptions') {
      if (this.subscriptionStatus) filters['status'] = this.subscriptionStatus;
    } else if (kind === 'invoices') {
      if (this.invoiceStatus) filters['status'] = this.invoiceStatus;
    }

    this.downloading = kind;
    this.platformService.downloadReport(kind, filters).subscribe({
      next: (blob) => {
        this.downloading = null;
        saveBlob(blob, `platform-${kind}.csv`);
        this.setSuccessKey('platform.reports.reportDownloaded');
        this.cdr.markForCheck();
      },
      error: async (error) => {
        this.downloading = null;
        this.errorMessage = await this.blobErrorMessage(error);
        this.cdr.markForCheck();
      },
    });
  }

  printSummary(): void {
    this.generatedAt = new Date();
    window.print();
  }

  private async blobErrorMessage(error: {
    error?: Blob | { message?: string };
  }): Promise<string> {
    const body = error?.error;
    if (body instanceof Blob) {
      try {
        const parsed = JSON.parse(await body.text()) as { message?: string };
        if (parsed.message) return parsed.message;
      } catch {
        // Fall through to the generic message.
      }
    } else if (body?.message) {
      return body.message;
    }
    return this.i18n.t('platform.reports.unableDownload');
  }
}
