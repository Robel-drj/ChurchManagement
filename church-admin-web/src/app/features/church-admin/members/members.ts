
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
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
  exportingCsv = false;
  preparingPrint = false;
  churchName = '';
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

  /** Export/print is a secretary-only tool; church admin does not see it. */
  get isSecretary(): boolean {
    return this.authService.getActiveChurchRole() === 'secretary';
  }

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    this.cdr.markForCheck();
    if (!membership?.churchId) {
      this.errorMessageKey = 'churchAdmin.shared.noActiveMembershipFound';
      return;
    }

    this.churchId = membership.churchId;
    this.churchName = membership.church?.name || '';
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


  // --------------------------------------------------
  // SECRETARY EXPORT / PRINT
  // --------------------------------------------------

  /** Every member matching the current search, across all API pages. */
  private async fetchAllFilteredMembers(): Promise<ChurchMember[]> {
    const pageLimit = 100; // backend listMembersQuerySchema max
    const all: ChurchMember[] = [];
    let page = 1;
    let totalPages = 1;

    do {
      const response = await firstValueFrom(
        this.memberService.getMembers(
          this.churchId,
          page,
          pageLimit,
          this.searchTerm
        )
      );
      all.push(...response.data.members);
      totalPages = response.data.pagination.totalPages;
      page++;
    } while (page <= totalPages);

    return all;
  }

  async exportMembersCsv(): Promise<void> {
    if (!this.isSecretary || this.exportingCsv || this.preparingPrint) return;

    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.exportingCsv = true;
    this.cdr.markForCheck();

    try {
      const members = await this.fetchAllFilteredMembers();

      if (members.length === 0) {
        this.errorMessageKey = 'churchAdmin.members.exportNoMembers';
        return;
      }

      const headers = [
        this.i18n.t('churchAdmin.shared.memberNumber'),
        this.i18n.t('churchAdmin.shared.fullName'),
        this.i18n.t('churchAdmin.shared.phone'),
        this.i18n.t('churchAdmin.shared.email'),
        this.i18n.t('churchAdmin.shared.gender'),
        this.i18n.t('churchAdmin.shared.dateOfBirth'),
        this.i18n.t('churchAdmin.shared.address'),
        this.i18n.t('churchAdmin.shared.emergencyContact'),
        this.i18n.t('churchAdmin.shared.joined'),
        this.i18n.t('churchAdmin.shared.status'),
      ];

      const rows = members.map((member) => [
        this.csvCell(member.member_number || '', true),
        this.csvCell(member.full_name),
        this.csvCell(member.phone, true),
        this.csvCell(member.email || ''),
        this.csvCell(member.gender ? this.genderLabel(member.gender) : ''),
        this.csvCell(this.dateOnly(member.date_of_birth)),
        this.csvCell(member.address || ''),
        this.csvCell(member.emergency_contact || '', true),
        this.csvCell(this.dateOnly(member.joined_at)),
        this.csvCell(this.statusLabel(member.membership_status)),
      ]);

      const csv = [headers.map((h) => this.csvCell(h)), ...rows]
        .map((row) => row.join(','))
        .join('\r\n');

      // UTF-8 BOM so Excel shows Amharic names correctly.
      const blob = new Blob(['\uFEFF' + csv], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `church-members-${this.todayStamp()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      this.successMessage = this.i18n.t(
        'churchAdmin.members.exportSuccess',
        { count: String(members.length) }
      );
    } catch (error) {
      this.setErrorMessage(error, 'churchAdmin.members.exportFailed');
    } finally {
      this.exportingCsv = false;
      this.cdr.markForCheck();
    }
  }

  async printMemberList(): Promise<void> {
    if (!this.isSecretary || this.exportingCsv || this.preparingPrint) return;

    // Open the print window on the click itself so popup blockers allow it.
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.members.printPopupBlocked';
      return;
    }

    this.errorMessage = '';
    this.errorMessageKey = '';
    this.successMessage = '';
    this.successMessageKey = '';
    this.preparingPrint = true;
    this.cdr.markForCheck();

    try {
      const members = await this.fetchAllFilteredMembers();

      if (members.length === 0) {
        printWindow.close();
        this.errorMessageKey = 'churchAdmin.members.exportNoMembers';
        return;
      }

      const rows = members
        .map(
          (member) => `<tr>
            <td>${this.escapeHtml(member.member_number || '—')}</td>
            <td>${this.escapeHtml(member.full_name)}</td>
            <td>${this.escapeHtml(member.phone)}</td>
            <td>${this.escapeHtml(this.statusLabel(member.membership_status))}</td>
            <td>${this.escapeHtml(this.dateOnly(member.joined_at))}</td>
          </tr>`
        )
        .join('');

      const searchNote = this.searchTerm.trim()
        ? `<p class="meta">${this.escapeHtml(
            this.i18n.t('churchAdmin.members.searchFilter', {
              term: this.searchTerm.trim(),
            })
          )}</p>`
        : '';

      printWindow.document.write(`<!DOCTYPE html>
<html lang="${this.i18n.language()}">
<head>
<meta charset="utf-8" />
<title>${this.escapeHtml(this.i18n.t('churchAdmin.members.memberList'))}</title>
<style>
  body { font-family: Arial, sans-serif; color: #1f2937; margin: 32px; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  h2 { margin: 0 0 12px; font-size: 16px; color: #2563eb; }
  .meta { margin: 2px 0; color: #6b7280; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
  th { text-align: left; padding: 8px 10px; background: #eff6ff; color: #1d4ed8;
       border-bottom: 2px solid #2563eb; text-transform: uppercase; font-size: 11px; }
  td { padding: 8px 10px; border-bottom: 1px solid #e5e7eb; }
  tr { page-break-inside: avoid; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>${this.escapeHtml(this.churchName)}</h1>
  <h2>${this.escapeHtml(this.i18n.t('churchAdmin.members.memberList'))}</h2>
  <p class="meta">${this.escapeHtml(
    this.i18n.t('churchAdmin.members.printedOn', { date: this.todayStamp() })
  )}</p>
  <p class="meta">${this.escapeHtml(
    this.i18n.t('churchAdmin.members.totalCount', {
      count: String(members.length),
    })
  )}</p>
  ${searchNote}
  <table>
    <thead><tr>
      <th>${this.escapeHtml(this.i18n.t('churchAdmin.shared.memberNumber'))}</th>
      <th>${this.escapeHtml(this.i18n.t('churchAdmin.shared.fullName'))}</th>
      <th>${this.escapeHtml(this.i18n.t('churchAdmin.shared.phone'))}</th>
      <th>${this.escapeHtml(this.i18n.t('churchAdmin.shared.status'))}</th>
      <th>${this.escapeHtml(this.i18n.t('churchAdmin.shared.joined'))}</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 100); };</script>
</body>
</html>`);
      printWindow.document.close();
      printWindow.focus();
    } catch (error) {
      printWindow.close();
      this.setErrorMessage(error, 'churchAdmin.members.printFailed');
    } finally {
      this.preparingPrint = false;
      this.cdr.markForCheck();
    }
  }

  printMemberIdCard(member: ChurchMember): void {
    if (!this.isSecretary) return;

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      this.errorMessage = '';
      this.errorMessageKey = 'churchAdmin.members.printPopupBlocked';
      return;
    }

    const photo = member.profile_image
      ? `<img class="photo" src="${this.escapeHtml(member.profile_image)}" alt="" />`
      : `<div class="photo initials">${this.escapeHtml(
          member.full_name.charAt(0).toUpperCase()
        )}</div>`;

    const line = (labelKey: string, value: string) =>
      `<div class="row"><span>${this.escapeHtml(
        this.i18n.t(labelKey)
      )}</span><strong>${this.escapeHtml(value || '—')}</strong></div>`;

    printWindow.document.write(`<!DOCTYPE html>
<html lang="${this.i18n.language()}">
<head>
<meta charset="utf-8" />
<title>${this.escapeHtml(this.i18n.t('churchAdmin.members.memberIdCard'))}</title>
<style>
  body { font-family: Arial, sans-serif; color: #1f2937; margin: 24px; }
  .card { width: 85.6mm; height: 54mm; box-sizing: border-box; overflow: hidden;
          border: 2px solid #2563eb; border-radius: 4mm; padding: 5mm;
          background: linear-gradient(135deg, #eff6ff, #ffffff 55%); }
  .church { font-size: 13px; font-weight: 700; color: #1d4ed8; margin: 0; }
  .card-title { font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase;
                color: #6b7280; margin: 1mm 0 3mm; }
  .body { display: flex; gap: 4mm; align-items: flex-start; }
  .photo { width: 22mm; height: 26mm; object-fit: cover; border-radius: 2mm;
           border: 1px solid #bfdbfe; flex-shrink: 0; }
  .initials { display: grid; place-items: center; background: #dbeafe;
              color: #1d4ed8; font-size: 22px; font-weight: 700; }
  .name { font-size: 15px; font-weight: 700; margin: 0 0 2mm; }
  .row { display: flex; gap: 2mm; font-size: 11px; margin: 1.2mm 0; }
  .row span { color: #6b7280; min-width: 24mm; }
  @media print { body { margin: 0; } .card { page-break-inside: avoid; } }
  @page { size: auto; margin: 10mm; }
</style>
</head>
<body>
  <div class="card">
    <p class="church">${this.escapeHtml(this.churchName)}</p>
    <p class="card-title">${this.escapeHtml(
      this.i18n.t('churchAdmin.members.memberIdCard')
    )}</p>
    <div class="body">
      ${photo}
      <div>
        <p class="name">${this.escapeHtml(member.full_name)}</p>
        ${line('churchAdmin.shared.memberNumber', member.member_number || '')}
        ${line('churchAdmin.shared.phone', member.phone)}
        ${line('churchAdmin.shared.joined', this.dateOnly(member.joined_at))}
        ${line(
          'churchAdmin.shared.status',
          this.statusLabel(member.membership_status)
        )}
      </div>
    </div>
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 100); };</script>
</body>
</html>`);
    printWindow.document.close();
    printWindow.focus();
  }

  /** One CSV field: always quoted, quotes doubled. Phone-like values keep
   *  their leading 0 / + in Excel via the ="..." form. */
  private csvCell(value: string, phoneLike = false): string {
    const text = value ?? '';
    if (phoneLike && /^[+0][\d\s-]*$/.test(text.trim())) {
      return `="${text.trim().replace(/"/g, '""')}"`;
    }
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  private dateOnly(value: string | null): string {
    return value ? value.substring(0, 10) : '';
  }

  private todayStamp(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  private escapeHtml(value: string): string {
    return (value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
