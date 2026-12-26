
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';
import {
  MemberService,
  ChurchMember,
} from '../../../core/service/member.service';

import {
  StaffService,
  ChurchStaff,
  AssignableStaffRole,
} from '../../../core/service/staff.service';

@Component({
  selector: 'app-church-staff',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './staff.html',
  styleUrl: './staff.scss',
})
export class Staff implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);
  churchId = '';

  staff: ChurchStaff[] = [];
  members: ChurchMember[] = [];

  loading = false;
  loadingMembers = false;
  saving = false;

  // Local messages are translation keys; server messages pass through.
  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';
  successMessageKey = '';
  successMessageParams: Record<string, string> = {};

  searchTerm = '';

  showAssignForm = false;
  selectedMembershipId = '';
  selectedRole: AssignableStaffRole = 'secretary';

  // label/description hold translation keys, resolved with i18n.t in
  // the template so they follow the selected language.
  readonly assignableRoles: {
    value: AssignableStaffRole;
    label: string;
    description: string;
  }[] = [
    {
      value: 'secretary',
      label: 'churchAdmin.shared.roleSecretary',
      description: 'churchAdmin.staff.secretaryDescription',
    },
    {
      value: 'money_collector',
      label: 'churchAdmin.shared.roleMoneyCollector',
      description: 'churchAdmin.staff.moneyCollectorDescriptionAssign',
    },
    {
      value: 'content_creator',
      label: 'churchAdmin.shared.roleContentCreator',
      description: 'churchAdmin.staff.contentCreatorDescription',
    },
  ];

  constructor(
    private authService: AuthService,
    private staffService: StaffService,
    private memberService: MemberService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.errorMessageKey = 'churchAdmin.shared.noActiveMembershipFound';
      return;
    }

    this.churchId = membership.churchId;

    this.loadStaff();
    this.loadMembers();
    this.cdr.markForCheck();
  }

  loadStaff(): void {
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.cdr.markForCheck();

    this.staffService.getStaff(this.churchId).subscribe({
      next: (response) => {
        this.staff = response.data || [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.setErrorMessage(error, 'churchAdmin.staff.loadStaffFailed');
        this.cdr.markForCheck();
      },
    });
  }

  loadMembers(): void {
    this.loadingMembers = true;
    this.cdr.markForCheck();
    this.memberService
      .getMembers(this.churchId, 1, 100, '')
      .subscribe({
        next: (response) => {
          this.members = response.data.members.filter(
            (member) => member.membership_status === 'active'
          );
          this.loadingMembers = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.loadingMembers = false;
          this.setErrorMessage(error, 'churchAdmin.staff.loadMembersFailed');
          this.cdr.markForCheck();
        },
      });
  }

  countRole(roleName: string): number {
    return this.staff.filter((person) =>
      person.staff_roles.includes(roleName)
    ).length;
  }

  get selectedRoleLabel(): string {
    return this.assignableRoles.find(
      (role) => role.value === this.selectedRole
    )?.label || '';
  }

  get selectedRoleDescription(): string {
    return this.assignableRoles.find(
      (role) => role.value === this.selectedRole
    )?.description || '';
  }

  get filteredStaff(): ChurchStaff[] {
    const search = this.searchTerm.trim().toLowerCase();

    if (!search) return this.staff;

    return this.staff.filter((person) =>
      [
        person.full_name,
        person.phone,
        person.email || '',
        person.member_number || '',
        ...person.staff_roles,
      ]
        .join(' ')
        .toLowerCase()
        .includes(search)
    );
  }
  get availableMembers(): ChurchMember[] {
    return this.members.filter((member) => {
      const existingStaff = this.staff.find(
        (person) => person.membership_id === member.membership_id
      );

      return (
        !existingStaff ||
        !existingStaff.staff_roles.includes(this.selectedRole)
      );
    });
  }

  openAssignForm(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.selectedMembershipId = '';
    this.selectedRole = 'secretary';
    this.showAssignForm = true;
    this.cdr.markForCheck();
  }

  closeAssignForm(): void {
    this.showAssignForm = false;
    this.selectedMembershipId = '';
    this.cdr.markForCheck();
  }

  assignRole(): void {
    if (!this.selectedMembershipId) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.staff.selectMemberError';
      return;
    }

    if (!this.selectedRole) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.staff.selectRoleError';
      return;
    }

    const member = this.members.find(
      (item) => item.membership_id === this.selectedMembershipId
    );

    const existingStaff = this.staff.find(
      (item) => item.membership_id === this.selectedMembershipId
    );

    if (existingStaff?.staff_roles.includes(this.selectedRole)) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.staff.alreadyHasRole';
      return;
    }

    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.saving = true;
    this.cdr.markForCheck();
    this.staffService
      .assignRole(
        this.churchId,
        this.selectedMembershipId,
        this.selectedRole
      )
      .subscribe({
        next: (response) => {
          this.saving = false;
          this.showAssignForm = false;

          this.successMessage = response.message || '';
          this.successMessageKey = response.message
            ? ''
            : {
                secretary: 'churchAdmin.staff.assignedSecretarySuccess',
                money_collector:
                  'churchAdmin.staff.assignedMoneyCollectorSuccess',
                content_creator:
                  'churchAdmin.staff.assignedContentCreatorSuccess',
              }[this.selectedRole];
          this.successMessageParams = {
            name:
              member?.full_name ||
              this.i18n.t('churchAdmin.shared.member'),
          };

          this.loadStaff();
        },
        error: (error) => {
          this.saving = false;
          this.setErrorMessage(error, 'churchAdmin.staff.assignFailed');
          this.cdr.markForCheck();
        },
      });
  }

  removeRole(person: ChurchStaff, role: string): void {
    if (!this.isAssignableRole(role)) {
      return;
    }

    const confirmed = window.confirm(
      this.i18n.t('churchAdmin.staff.removeConfirm', {
        role: this.formatRole(role),
        name: person.full_name,
      })
    );

    if (!confirmed) return;

    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.cdr.markForCheck();

    this.staffService
      .removeRole(
        this.churchId,
        person.membership_id,
        role
      )
      .subscribe({
        next: (response) => {
          this.successMessage = response.message || '';
          this.successMessageKey = response.message
            ? ''
            : {
                secretary: 'churchAdmin.staff.removedSecretarySuccess',
                money_collector:
                  'churchAdmin.staff.removedMoneyCollectorSuccess',
                content_creator:
                  'churchAdmin.staff.removedContentCreatorSuccess',
              }[role as AssignableStaffRole] ?? '';
          this.successMessageParams = {};

          this.loadStaff();
        },
        error: (error) => {
          this.setErrorMessage(error, 'churchAdmin.staff.removeFailed');
          this.cdr.markForCheck();
        },
      });
  }

  isAssignableRole(role: string): role is AssignableStaffRole {
    return (
      role === 'secretary' ||
      role === 'money_collector' ||
      role === 'content_creator'
    );
  }

  formatRole(role: string): string {
    const keys: Record<string, string> = {
      church_admin: 'churchAdmin.shared.roleChurchAdmin',
      secretary: 'churchAdmin.shared.roleSecretary',
      money_collector: 'churchAdmin.shared.roleMoneyCollector',
      content_creator: 'churchAdmin.shared.roleContentCreator',
      member: 'churchAdmin.shared.roleMember',
    };
    const key = keys[role];
    if (key) return this.i18n.t(key);

    return role
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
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

  getRoleClass(role: string): string {
    switch (role) {
      case 'church_admin':
        return 'role-admin';
      case 'secretary':
        return 'role-secretary';
      case 'money_collector':
        return 'role-finance';
      case 'content_creator':
        return 'role-content';
      default:
        return 'role-default';
    }
  }

  trackByMembership(
    index: number,
    person: ChurchStaff
  ): string {
    return person.membership_id;
  }

  private setErrorMessage(error: any, fallbackKey: string): void {
    const message =
      error?.error?.message || error?.error?.error?.message || error?.message;
    this.errorMessage = message || '';
    this.errorMessageKey = message ? '' : fallbackKey;
  }
}
