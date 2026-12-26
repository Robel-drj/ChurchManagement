
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { LanguageService } from '../../../core/i18n/language.service';

import { AuthService } from '../../../core/service/auth.service';
import {
  MemberService,
  ChurchMember,
  MemberDetailsResponse,
  RegisterMemberRequest,
  UpdateMemberProfileRequest,
} from '../../../core/service/member.service';

@Component({
  selector: 'app-church-members',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './members.html',
  styleUrl: './members.scss',
})
export class Members implements OnInit {
  readonly i18n = inject(LanguageService);
    private readonly cdr = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  churchId = '';

  members: ChurchMember[] = [];
  selectedMember: MemberDetailsResponse['data'] | null = null;

  loading = false;
  saving = false;
  detailsLoading = false;
  statusUpdatingMembershipId: string | null = null;

  // Local messages are translation keys; server messages pass through.
  errorMessage = '';
  errorMessageKey = '';
  successMessage = '';
  successMessageKey = '';

  searchTerm = '';
  currentPage = 1;
  pageSize = 20;
  totalMembers = 0;
  totalPages = 0;

  showRegisterForm = false;
  showDetailsModal = false;
  showEditForm = false;

  registerData = {
    full_name: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
    gender: '',
    date_of_birth: '',
    address: '',
    emergency_contact: '',
  };

  editData = {
    gender: '',
    date_of_birth: '',
    address: '',
    emergency_contact: '',
    phone: '',
  };
showPasswordForm = false;
passwordUpdating = false;
newPassword = '';
confirmPassword = '';
passwordError = '';
passwordErrorKey = '';
passwordSuccess = '';

get canUpdateMemberPassword(): boolean {
  const roles = this.selectedMember?.roles;
  return !!this.authService.getActiveMembership()?.roles.includes('church_admin')
    && roles?.length === 1
    && roles[0] === 'member';
}
hideFailedAvatar(event: Event): void {
  const image = event.currentTarget as HTMLImageElement;
  image.hidden = true;
}
closePasswordForm(): void {
  this.showPasswordForm = false;
  this.newPassword = '';
  this.confirmPassword = '';
  this.passwordError = '';
  this.passwordErrorKey = '';
}

updateMemberPassword(): void {
  if (!this.selectedMember || !this.canUpdateMemberPassword || this.passwordUpdating) return;

  this.passwordError = '';
  this.passwordErrorKey = '';
  this.passwordSuccess = '';

  if (this.newPassword.length < 8 || new TextEncoder().encode(this.newPassword).length > 72) {
    this.passwordErrorKey = 'churchAdmin.members.passwordLengthError';
    return;
  }

  if (this.newPassword !== this.confirmPassword) {
    this.passwordErrorKey = 'churchAdmin.members.passwordsMustMatch';
    return;
  }

  this.passwordUpdating = true;

  this.memberService
    .updateMemberPassword(this.churchId, this.selectedMember.membership_id, this.newPassword)
    .subscribe({
      next: (response) => {
        this.passwordUpdating = false;
        this.closePasswordForm();
        this.passwordSuccess = response.message;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.passwordUpdating = false;
        this.setPasswordErrorMessage(error, 'churchAdmin.members.passwordUpdateFailed');
        this.cdr.markForCheck();
      },
    });
}
  constructor(
    private memberService: MemberService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    this.cdr.markForCheck();
    if (!membership?.churchId) {
      this.errorMessageKey = 'churchAdmin.shared.noActiveMembershipFound';
      return;
    }

    this.churchId = membership.churchId;
    this.loadMembers();

    if (this.route.snapshot.queryParamMap.get('action') === 'register') {
      this.openRegisterForm();
    }
  }

  loadMembers(): void {
    if (!this.churchId) return;

    this.cdr.markForCheck();
    this.loading = true;
    this.errorMessage = '';
    this.errorMessageKey = '';

    this.memberService
      .getMembers(
        this.churchId,
        this.currentPage,
        this.pageSize,
        this.searchTerm
      )
      .subscribe({
        next: (response) => {
          this.members = response.data.members;
          this.totalMembers = response.data.pagination.total;
          this.totalPages = response.data.pagination.totalPages;
          this.currentPage = response.data.pagination.page;
          this.loading = false;
          
    this.cdr.markForCheck();
        },
        error: (error) => {
          this.loading = false;
          this.setErrorMessage(error, 'churchAdmin.members.loadFailed');
        },
      });
  }

  searchMembers(): void {
    this.currentPage = 1;
    this.loadMembers();
    
    this.cdr.markForCheck();
  }

  clearSearch(): void {
    this.searchTerm = '';
    this.currentPage = 1;
    this.loadMembers();
    
    this.cdr.markForCheck();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) {
      return;
    }

    this.currentPage = page;
    this.loadMembers();
    
    this.cdr.markForCheck();
  }

  openRegisterForm(): void {
    this.resetRegisterForm();
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.showRegisterForm = true;
    
    this.cdr.markForCheck();
  }

  closeRegisterForm(): void {
    this.showRegisterForm = false;
    this.resetRegisterForm();
    
    this.cdr.markForCheck();
  }

  resetRegisterForm(): void {
    this.registerData = {
      full_name: '',
      phone: '',
      email: '',
      password: '',
      confirmPassword: '',
      gender: '',
      date_of_birth: '',
      address: '',
      emergency_contact: '',
      
    };
  }

  registerMember(): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';

    this.cdr.markForCheck();
    if (
      !this.registerData.full_name.trim() ||
      !this.registerData.phone.trim() ||
      !this.registerData.password
    ) {
      this.errorMessageKey = 'churchAdmin.members.registerRequired';
      return;
    }

    if (this.registerData.password.length < 8) {
      this.errorMessageKey = 'churchAdmin.members.passwordMinLength';
      return;
    }

    if (
      this.registerData.password !== this.registerData.confirmPassword
    ) {
      this.errorMessageKey = 'churchAdmin.members.passwordsDoNotMatch';
      return;
    }

    const payload: RegisterMemberRequest = {
      full_name: this.registerData.full_name.trim(),
      phone: this.registerData.phone.trim(),
      password: this.registerData.password,
      ...(this.registerData.email.trim()
        ? { email: this.registerData.email.trim() }
        : {}),
      ...(this.registerData.gender
        ? { gender: this.registerData.gender }
        : {}),
      ...(this.registerData.date_of_birth
        ? { date_of_birth: this.registerData.date_of_birth }
        : {}),
      ...(this.registerData.address.trim()
        ? { address: this.registerData.address.trim() }
        : {}),
      ...(this.registerData.emergency_contact.trim()
        ? { emergency_contact: this.registerData.emergency_contact.trim() }
        : {}),
    };

    this.saving = true;

    this.memberService.registerMember(this.churchId, payload).subscribe({
      next: (response) => {
        this.saving = false;
        this.showRegisterForm = false;
        this.resetRegisterForm();

        this.successMessage = response.message || '';
        this.successMessageKey = response.message
          ? ''
          : 'churchAdmin.members.registered';

        this.currentPage = 1;
        this.loadMembers();
      },
      error: (error) => {
        this.saving = false;
        this.setErrorMessage(error, 'churchAdmin.members.registerFailed');
      },
    });
  }

  openMemberDetails(member: ChurchMember): void {
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.selectedMember = null;
    this.showDetailsModal = true;
    this.detailsLoading = true;

    this.cdr.markForCheck();
    this.memberService
      .getMemberDetails(this.churchId, member.membership_id)
      .subscribe({
        next: (response) => {
          this.selectedMember = response.data;
          this.detailsLoading = false;
        },
        error: (error) => {
          this.detailsLoading = false;
          this.setErrorMessage(error, 'churchAdmin.members.detailsFailed');
        },
      });
  }

  closeMemberDetails(): void {
    if (this.passwordUpdating) return;
this.closePasswordForm();
this.passwordSuccess = '';
    this.showDetailsModal = false;
    this.selectedMember = null;
    this.showEditForm = false;
    
    this.cdr.markForCheck();
  }

  openEditForm(): void {
    if (!this.selectedMember) return;

    this.editData = {
      gender: this.selectedMember.gender || '',
      phone: this.selectedMember.phone || '',
      date_of_birth: this.formatDateForInput(
        this.selectedMember.date_of_birth
      ),
      address: this.selectedMember.address || '',
      emergency_contact: this.selectedMember.emergency_contact || '',
    };

    this.showEditForm = true;
  }

  closeEditForm(): void {
    this.showEditForm = false;
  }

  updateMemberProfile(): void {
    if (!this.selectedMember) return;

    this.errorMessage = '';
    this.errorMessageKey = '';
const phone = this.editData.phone.trim();
const phoneChanged =
  this.canUpdateMemberPassword && phone !== this.selectedMember.phone;

if (
  phoneChanged &&
  (phone.replace(/\D/g, '').length < 7 || phone.length > 20)
) {
  this.errorMessageKey = 'churchAdmin.members.phoneValidation';
  return;
}
    const payload: UpdateMemberProfileRequest = {
      gender: this.editData.gender.trim() || null,
      ...(phoneChanged ? { phone } : {}),
      date_of_birth: this.editData.date_of_birth || null,
      address: this.editData.address.trim() || null,
      emergency_contact: this.editData.emergency_contact.trim() || null,
    };

    this.saving = true;

    this.memberService
      .updateMemberProfile(
        this.churchId,
        this.selectedMember.membership_id,
        
        payload
      )
      .subscribe({
        next: (response) => {
          this.saving = false;
          this.cdr.markForCheck();
          this.showEditForm = false;
          this.successMessage = response.message || '';
          this.successMessageKey = response.message
            ? ''
            : 'churchAdmin.members.profileUpdated';

          this.openMemberDetails({
            ...this.selectedMember!,
          } as ChurchMember);

          this.loadMembers();
        },
        error: (error) => {
          this.saving = false;
          this.setErrorMessage(error, 'churchAdmin.members.profileUpdateFailed');
        },
      });
  }

  toggleMembershipStatus(member: ChurchMember): void {
    if (this.statusUpdatingMembershipId === member.membership_id) {
      return;
    }

    const nextStatus =
      member.membership_status === 'active' ? 'suspended' : 'active';

    const confirmed = window.confirm(
      this.i18n.t(
        nextStatus === 'suspended'
          ? 'churchAdmin.members.suspendConfirm'
          : 'churchAdmin.members.activateConfirm',
        { name: member.full_name }
      )
    );

    if (!confirmed) return;

    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.statusUpdatingMembershipId = member.membership_id;

    this.cdr.markForCheck();
    this.memberService
      .updateMemberStatus(this.churchId, member.membership_id, {
        membership_status: nextStatus,
      })
      .subscribe({
        next: (response) => {
          this.statusUpdatingMembershipId = null;
          member.membership_status = nextStatus;
          this.successMessage = response.message || '';
          this.successMessageKey = response.message
            ? ''
            : nextStatus === 'suspended'
              ? 'churchAdmin.members.suspendedSuccess'
              : 'churchAdmin.members.activatedSuccess';

          if (
            this.selectedMember?.membership_id === member.membership_id
          ) {
            this.selectedMember.membership_status = nextStatus;
          }

          this.cdr.markForCheck();
          this.loadMembers();
        },
        error: (error) => {
          this.statusUpdatingMembershipId = null;
          this.setErrorMessage(
            error,
            nextStatus === 'suspended'
              ? 'churchAdmin.members.suspendFailed'
              : 'churchAdmin.members.activateFailed'
          );
          this.cdr.markForCheck();
        },
      });
  }

  isMembershipStatusUpdating(member: ChurchMember): boolean {
    return this.statusUpdatingMembershipId === member.membership_id;
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'active':
        return 'status-active';
      case 'pending':
        return 'status-pending';
      case 'suspended':
        return 'status-suspended';
      default:
        return '';
    }
  }

  getPageNumbers(): number[] {
    const pages: number[] = [];

    for (let page = 1; page <= this.totalPages; page++) {
      pages.push(page);
    }

    return pages;
  }

  private formatDateForInput(value: string | null): string {
    if (!value) return '';

    return value.substring(0, 10);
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

  rolesLabel(roles: string[]): string {
    return roles.length
      ? roles.map((role) => this.roleLabel(role)).join(', ')
      : this.i18n.t('churchAdmin.shared.member');
  }

  genderLabel(gender: string): string {
    const keys: Record<string, string> = {
      Male: 'churchAdmin.shared.male',
      Female: 'churchAdmin.shared.female',
      Other: 'churchAdmin.shared.other',
    };
    const key = keys[gender];
    return key ? this.i18n.t(key) : gender;
  }

  private serverMessage(error: any): string {
    return (
      error?.error?.message || error?.error?.error?.message || error?.message || ''
    );
  }

  private setErrorMessage(error: any, fallbackKey: string): void {
    const message = this.serverMessage(error);
    this.errorMessage = message;
    this.errorMessageKey = message ? '' : fallbackKey;
  }

  private setPasswordErrorMessage(error: any, fallbackKey: string): void {
    const message = this.serverMessage(error);
    this.passwordError = message;
    this.passwordErrorKey = message ? '' : fallbackKey;
  }
}
