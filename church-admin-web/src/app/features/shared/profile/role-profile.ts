import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';

@Component({
  selector: 'app-role-profile',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './role-profile.html',
  styleUrl: './role-profile.scss',
})
export class RoleProfile {
  readonly i18n = inject(LanguageService);
  private readonly authService = inject(AuthService);

  readonly user = this.authService.getCurrentUser();
  readonly membership = this.authService.getActiveMembership();
  readonly activeRole = this.authService.getActiveChurchRole();

  get userInitials(): string {
    const name = this.user?.fullName?.trim() || 'User';

    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }

  get dashboardRoute(): string {
    return this.authService.getRouteForChurchRole(this.activeRole || '');
  }

  formatRole(role: string): string {
    switch (role) {
      case 'secretary':
        return this.i18n.t('roles.profile.roleSecretary');
      case 'money_collector':
        return this.i18n.t('roles.profile.roleMoneyCollector');
      case 'content_creator':
        return this.i18n.t('roles.profile.roleContentCreator');
      case 'church_admin':
        return this.i18n.t('roles.profile.roleChurchAdmin');
      case 'member':
        return this.i18n.t('roles.profile.roleMember');
      case 'platform_admin':
        return this.i18n.t('roles.profile.rolePlatformAdmin');
      case 'super_admin':
        return this.i18n.t('roles.profile.roleSuperAdmin');
      default:
        return role
          .split('_')
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ');
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'active':
        return this.i18n.t('roles.profile.statusActive');
      case 'inactive':
        return this.i18n.t('roles.profile.statusInactive');
      case 'pending':
        return this.i18n.t('roles.profile.statusPending');
      case 'suspended':
        return this.i18n.t('roles.profile.statusSuspended');
      case 'approved':
        return this.i18n.t('roles.profile.statusApproved');
      case 'rejected':
        return this.i18n.t('roles.profile.statusRejected');
      default:
        return status
          ? status.charAt(0).toUpperCase() + status.slice(1).toLowerCase()
          : status;
    }
  }
}
