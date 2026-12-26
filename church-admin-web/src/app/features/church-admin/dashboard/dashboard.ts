import { CommonModule } from '@angular/common';
import { ChangeDetectorRef,Component, OnInit,inject } from '@angular/core';
import { ChurchService, ChurchDashboardData } from '../../../core/service/church.service';
import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-church-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  readonly i18n = inject(LanguageService);
    private readonly cdr = inject(ChangeDetectorRef);
  dashboard: ChurchDashboardData | null = null;

  loading = true;
  // Local messages are translation keys so they follow the language;
  // server messages are shown as the server sent them.
  errorMessage = '';
  errorMessageKey = '';

  constructor(
    private churchService: ChurchService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    this.loadDashboard();
     this.cdr.markForCheck();
  }

  loadDashboard(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.dashboard.noActiveMembershipSelected';
      this.loading = false;
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
 this.cdr.markForCheck();
    this.churchService.getDashboard(membership.churchId).subscribe({
      next: (response) => {
        this.dashboard = response.data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.errorMessage = error?.error?.message || '';
        this.errorMessageKey = this.errorMessage
          ? ''
          : 'churchAdmin.dashboard.loadFailed';
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  statusLabel(status: string): string {
    const keys: Record<string, string> = {
      active: 'churchAdmin.shared.statusActive',
      pending: 'churchAdmin.shared.statusPending',
      suspended: 'churchAdmin.shared.statusSuspended',
    };
    const key = keys[status];
    return key ? this.i18n.t(key) : status;
  }

  roleLabel(role: string): string {
    const keys: Record<string, string> = {
      church_admin: 'churchAdmin.shared.roleChurchAdmin',
      secretary: 'churchAdmin.shared.roleSecretary',
      money_collector: 'churchAdmin.shared.roleMoneyCollector',
      content_creator: 'churchAdmin.shared.roleContentCreator',
      member: 'churchAdmin.shared.roleMember',
    };
    const key = keys[role];
    return key ? this.i18n.t(key) : role;
  }

  get registrationMaximum(): number {
    if (!this.dashboard?.recentRegistrations.length) return 1;

    return Math.max(
      1,
      ...this.dashboard.recentRegistrations.map(
        (item) => item.registrations
      )
    );
  }

  getRegistrationHeight(count: number): number {
    return Math.max(5, (count / this.registrationMaximum) * 100);
  }
}