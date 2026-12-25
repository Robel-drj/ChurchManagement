import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import {
  PlatformService,
  SystemStatus,
} from '../../../core/service/platform.service';

interface StatusRow {
  label: string;
  value: string;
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
  private readonly platformService = inject(PlatformService);
  private readonly cdr = inject(ChangeDetectorRef);

  status: SystemStatus | null = null;
  rows: StatusRow[] = [];
  loading = false;
  errorMessage = '';
  checkedAt: Date | null = null;

  ngOnInit(): void {
    this.loadStatus();
  }

  loadStatus(): void {
    this.loading = true;
    this.errorMessage = '';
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
          error.error?.message || 'Unable to load system status.';
        this.cdr.markForCheck();
      },
    });
  }

  private boolRow(label: string, value: boolean | undefined): StatusRow {
    if (value === undefined) return { label, value: 'Unknown', ok: null };
    return { label, value: value ? 'Configured' : 'Not configured', ok: value };
  }

  private textRow(
    label: string,
    value: string | boolean | undefined,
  ): StatusRow {
    if (value === undefined || value === null || value === '') {
      return { label, value: 'Unknown', ok: null };
    }
    if (typeof value === 'boolean') {
      return { label, value: value ? 'OK' : 'Unavailable', ok: value };
    }
    const ok = /^(ok|healthy|connected|up|online|active)$/i.test(value)
      ? true
      : /^(error|down|offline|unavailable|failed)$/i.test(value)
        ? false
        : null;
    return { label, value, ok };
  }

  private buildRows(status: SystemStatus): StatusRow[] {
    return [
      this.textRow('API', status.apiStatus ?? status.api ?? status.status),
      this.textRow(
        'Database',
        status.databaseStatus ??
          status.database ??
          (status.databaseConnected === undefined
            ? undefined
            : status.databaseConnected),
      ),
      this.boolRow(
        'Email code (OTP)',
        status.otpConfigured ?? status.emailOtpConfigured ?? status.otpEnabled,
      ),
      this.boolRow(
        status.emailProvider
          ? `Email provider (${status.emailProvider})`
          : 'Email provider (Brevo)',
        status.brevoConfigured ?? status.emailProviderConfigured,
      ),
      this.textRow('Version', status.version),
      this.textRow('Environment', status.environment),
      {
        label: 'Server time',
        value: status.serverTime
          ? new Date(status.serverTime).toLocaleString()
          : 'Unknown',
        ok: status.serverTime ? true : null,
      },
      {
        label: 'Database migration',
        value:
          status.migrationRequired === undefined
            ? 'Unknown'
            : status.migrationRequired
              ? 'Migration required'
              : 'Up to date',
        ok:
          status.migrationRequired === undefined
            ? null
            : !status.migrationRequired,
      },
    ];
  }
}
