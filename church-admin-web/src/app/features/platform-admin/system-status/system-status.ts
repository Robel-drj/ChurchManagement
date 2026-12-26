import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import {
  PlatformService,
  SystemStatus,
} from '../../../core/service/platform.service';
import { LanguageService } from '../../../core/i18n/language.service';

interface StatusRow {
  labelKey: string;
  labelParams?: Record<string, string>;
  value: string;
  valueKey?: string;
  ok: boolean | null;
}

@Component({
  selector: 'app-system-status',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './system-status.html',
  styleUrls: ['../shared/platform-page.scss', './system-status.scss'],
})
export class SystemStatusPage implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly cdr = inject(ChangeDetectorRef);

  status: SystemStatus | null = null;
  rows: StatusRow[] = [];
  loading = false;
  errorMessage = '';
  successMessage = '';
  checkedAt: Date | null = null;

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
    this.loadStatus();
  }

  loadStatus(): void {
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.platformService.getSystemStatus().subscribe({
      next: (response) => {
        this.status = response.data ?? {};
        this.rows = this.buildRows(this.status);
        this.checkedAt = new Date();
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.errorMessage =
          error.error?.message ||
          this.i18n.t('platform.systemStatus.unableLoad');
        this.cdr.markForCheck();
      },
    });
  }

  private boolRow(
    labelKey: string,
    value: boolean | undefined,
    labelParams?: Record<string, string>,
  ): StatusRow {
    if (value === undefined) {
      return {
        labelKey,
        labelParams,
        value: '',
        valueKey: 'platform.systemStatus.unknown',
        ok: null,
      };
    }
    return {
      labelKey,
      labelParams,
      value: '',
      valueKey: value
        ? 'platform.systemStatus.configured'
        : 'platform.systemStatus.notConfigured',
      ok: value,
    };
  }

  private textRow(
    labelKey: string,
    value: string | boolean | undefined,
  ): StatusRow {
    if (value === undefined || value === null || value === '') {
      return {
        labelKey,
        value: '',
        valueKey: 'platform.systemStatus.unknown',
        ok: null,
      };
    }
    if (typeof value === 'boolean') {
      return {
        labelKey,
        value: '',
        valueKey: value
          ? 'platform.systemStatus.ok'
          : 'platform.systemStatus.unavailable',
        ok: value,
      };
    }
    const ok = /^(ok|healthy|connected|up|online|active)$/i.test(value)
      ? true
      : /^(error|down|offline|unavailable|failed)$/i.test(value)
        ? false
        : null;
    return { labelKey, value, ok };
  }

  private buildRows(status: SystemStatus): StatusRow[] {
    return [
      this.textRow('platform.systemStatus.api', status.apiStatus ?? status.api ?? status.status),
      this.textRow(
        'platform.systemStatus.database',
        status.databaseStatus ??
          status.database ??
          (status.databaseConnected === undefined
            ? undefined
            : status.databaseConnected),
      ),
      this.boolRow(
        'platform.systemStatus.emailCode',
        status.otpConfigured ?? status.emailOtpConfigured ?? status.otpEnabled,
      ),
      this.boolRow(
        status.emailProvider
          ? 'platform.systemStatus.emailProvider'
          : 'platform.systemStatus.emailProviderDefault',
        status.brevoConfigured ?? status.emailProviderConfigured,
        status.emailProvider ? { provider: status.emailProvider } : undefined,
      ),
      this.textRow('platform.systemStatus.version', status.version),
      this.textRow('platform.systemStatus.environment', status.environment),
      {
        labelKey: 'platform.systemStatus.serverTime',
        value: status.serverTime
          ? new Date(status.serverTime).toLocaleString(
              this.i18n.language() === 'am' ? 'am-ET' : undefined,
            )
          : '',
        valueKey: status.serverTime
          ? undefined
          : 'platform.systemStatus.unknown',
        ok: status.serverTime ? true : null,
      },
      {
        labelKey: 'platform.systemStatus.databaseMigration',
        value: '',
        valueKey:
          status.migrationRequired === undefined
            ? 'platform.systemStatus.unknown'
            : status.migrationRequired
              ? 'platform.systemStatus.migrationRequired'
              : 'platform.systemStatus.upToDate',
        ok:
          status.migrationRequired === undefined
            ? null
            : !status.migrationRequired,
      },
    ];
  }
}
