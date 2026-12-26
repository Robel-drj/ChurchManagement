import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  QueryList,
  ViewChildren,
  inject,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import {
  AcceptedInvitation,
  AcceptInvitationRequest,
  InvitationDetails,
  InvitationOtpGate,
  InvitationService,
} from '../../../core/service/invitation.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { LanguageToggle } from '../../../core/i18n/language-toggle';

function passwordsMatch(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password')?.value;
  const confirmation = control.get('confirmPassword')?.value;

  return password === confirmation ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-accept-invitation',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, LanguageToggle],
  templateUrl: './accept-invitation.html',
  styleUrl: './accept-invitation.scss',
})
export class AcceptInvitation implements OnInit, OnDestroy {
  readonly i18n = inject(LanguageService);
  private readonly fb = inject(FormBuilder);
  private readonly invitationService = inject(InvitationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  readonly tokenForm = this.fb.nonNullable.group({
    token: [
      '',
      [
        Validators.required,
        Validators.pattern(/^[0-9a-f]{64}$/i),
      ],
    ],
  });

  readonly acceptanceForm = this.fb.nonNullable.group(
    {
      fullName: [''],
      email: [''],
      phone: [''],
      password: ['', [Validators.required]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordsMatch }
  );

  readonly otpForm = this.fb.nonNullable.group({
    otpCode: [
      '',
      [Validators.required, Validators.pattern(/^[0-9]{6}$/)],
    ],
  });

  otpDigits: string[] = Array.from({ length: 6 }, () => '');

  @ViewChildren('otpDigitInput')
  private otpDigitInputs?: QueryList<ElementRef<HTMLInputElement>>;

  invitation: InvitationDetails | null = null;
  invitationGate: InvitationOtpGate | null = null;
  acceptedInvitation: AcceptedInvitation | null = null;
  invitationToken = '';
  loadingInvitation = false;
  submitting = false;
  sendingOtp = false;
  verifyingOtp = false;
  private otpVerificationToken = '';
  otpSent = false;
  // Local messages are translation keys so they follow the language;
  // server messages are shown as the server sent them.
  otpMessage = '';
  otpMessageKey = '';
  otpErrorMessage = '';
  otpErrorMessageKey = '';
  otpVerificationState: 'idle' | 'checking' | 'success' | 'error' = 'idle';
  otpVerificationMessage = '';
  otpVerificationMessageKey = '';
  otpResendSeconds = 0;
  otpExpiresSeconds = 0;
  errorMessage = '';
  errorMessageKey = '';
  private otpTimer: ReturnType<typeof setInterval> | null = null;
  private otpSuccessTimer: ReturnType<typeof setTimeout> | null = null;
  private otpVerifyRequestId = 0;
  private lastAutoVerifiedOtpCode = '';
  private sendOtpSubscription: Subscription | null = null;
  private verifyOtpSubscription: Subscription | null = null;

  ngOnInit(): void {
    const token =
      this.route.snapshot.queryParamMap.get('token')?.trim() || '';

    if (token) {
      this.tokenForm.controls.token.setValue(token);
      this.loadInvitation(token);
    }
  }

  ngOnDestroy(): void {
    this.otpVerifyRequestId++;
    this.clearOtpTimer();
    this.clearOtpSuccessTimer();
    this.sendOtpSubscription?.unsubscribe();
    this.verifyOtpSubscription?.unsubscribe();
  }

  continueWithToken(): void {
    if (this.tokenForm.invalid || this.loadingInvitation) {
      this.tokenForm.markAllAsTouched();
      return;
    }

    const token = this.tokenForm.controls.token.value.trim();

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { token },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });

    this.loadInvitation(token);
  }

  sendOtp(): void {
    if (
      !this.invitationGate?.otpRequired ||
      !this.invitationToken ||
      this.sendingOtp ||
      this.verifyingOtp ||
      this.otpVerificationState === 'success' ||
      this.otpResendSeconds > 0
    ) {
      return;
    }

    this.otpVerifyRequestId++;
    this.clearOtpSuccessTimer();
    this.sendingOtp = true;
    this.otpMessage = '';
    this.otpMessageKey = '';
    this.otpErrorMessage = '';
    this.otpErrorMessageKey = '';
    this.otpVerificationState = 'idle';
    this.otpVerificationMessage = '';
    this.otpVerificationMessageKey = '';
    this.lastAutoVerifiedOtpCode = '';

    this.sendOtpSubscription?.unsubscribe();
    this.sendOtpSubscription = this.invitationService
      .sendInvitationOtp(this.invitationToken)
      .subscribe({
        next: (response) => {
          this.sendingOtp = false;
          this.otpSent = true;
          this.clearOtpDigits();
          this.otpMessage = response.message || '';
          this.otpMessageKey = response.message
            ? ''
            : 'auth.invitation.codeSent';
          if (response.data.otpDestinationMasked && this.invitationGate) {
            this.invitationGate = {
              ...this.invitationGate,
              otpDestinationMasked: response.data.otpDestinationMasked,
            };
          }
          this.startOtpCountdowns(
            response.data.otpExpiresInSeconds,
            response.data.otpResendAfterSeconds
          );
          this.changeDetectorRef.markForCheck();
        },
        error: (error) => {
          this.sendingOtp = false;
          this.otpErrorMessage = error.error?.message || '';
          this.otpErrorMessageKey = this.otpErrorMessage
            ? ''
            : 'auth.invitation.sendCodeFailed';
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  onOtpDigitInput(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '');

    if (digits.length > 1) {
      this.fillOtpDigits(digits, digits.length >= 6 ? 0 : index);
      return;
    }

    this.otpDigits[index] = digits;
    input.value = digits;
    this.syncOtpCode();

    if (digits && index < this.otpDigits.length - 1) {
      this.focusOtpDigit(index + 1);
    }
  }

  onOtpDigitKeydown(index: number, event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      this.otpDigits[index] = event.key;
      this.syncOtpCode();
      if (index < this.otpDigits.length - 1) {
        this.focusOtpDigit(index + 1);
      } else {
        (event.target as HTMLInputElement).select();
      }
      return;
    }

    switch (event.key) {
      case 'Backspace':
        if (!this.otpDigits[index] && index > 0) {
          event.preventDefault();
          this.otpDigits[index - 1] = '';
          this.syncOtpCode();
          this.focusOtpDigit(index - 1);
        }
        break;
      case 'Delete':
        if (this.otpDigits[index]) {
          event.preventDefault();
          this.otpDigits[index] = '';
          this.syncOtpCode();
        }
        break;
      case 'ArrowLeft':
        if (index > 0) {
          event.preventDefault();
          this.focusOtpDigit(index - 1);
        }
        break;
      case 'ArrowRight':
        if (index < this.otpDigits.length - 1) {
          event.preventDefault();
          this.focusOtpDigit(index + 1);
        }
        break;
      case 'Home':
        event.preventDefault();
        this.focusOtpDigit(0);
        break;
      case 'End':
        event.preventDefault();
        this.focusOtpDigit(this.otpDigits.length - 1);
        break;
      default:
        if (event.key.length === 1) {
          event.preventDefault();
        }
    }
  }

  onOtpPaste(index: number, event: ClipboardEvent): void {
    event.preventDefault();
    const digits = (event.clipboardData?.getData('text') || '').replace(
      /\D/g,
      ''
    );
    if (digits) {
      this.fillOtpDigits(digits, digits.length >= 6 ? 0 : index);
    }
  }

  onOtpDigitFocus(event: FocusEvent): void {
    (event.target as HTMLInputElement).select();
  }

  onOtpFocusOut(event: FocusEvent): void {
    const group = event.currentTarget as HTMLElement;
    const next = event.relatedTarget as Node | null;
    if (!next || !group.contains(next)) {
      this.otpForm.controls.otpCode.markAsTouched();
    }
  }

  verifyOtp(): void {
    if (
      !this.invitationGate ||
      !this.invitationToken ||
      this.verifyingOtp ||
      this.otpVerificationState === 'success' ||
      this.otpForm.invalid
    ) {
      this.otpForm.markAllAsTouched();
      return;
    }

    const invitationToken = this.invitationToken;
    const otpCode = this.otpForm.controls.otpCode.value.trim();
    const requestId = ++this.otpVerifyRequestId;

    this.lastAutoVerifiedOtpCode = otpCode;
    this.verifyingOtp = true;
    this.otpVerificationState = 'checking';
    this.otpVerificationMessage = '';
    this.otpVerificationMessageKey = 'auth.invitation.checkingCode';
    this.otpMessage = '';
    this.otpMessageKey = '';
    this.otpErrorMessage = '';
    this.otpErrorMessageKey = '';
    this.changeDetectorRef.markForCheck();

    this.verifyOtpSubscription?.unsubscribe();
    this.verifyOtpSubscription = this.invitationService
      .verifyInvitationOtp(invitationToken, otpCode)
      .subscribe({
        next: (response) => {
          if (!this.isCurrentOtpVerification(requestId, invitationToken, otpCode)) {
            return;
          }

          this.verifyingOtp = false;
          this.otpVerificationState = 'success';
          this.otpVerificationMessage = '';
          this.otpVerificationMessageKey =
            'auth.invitation.emailVerifiedOpening';
          this.otpVerificationToken = response.data.otpVerificationToken;
          this.storeOtpVerificationToken(
            invitationToken,
            this.otpVerificationToken
          );
          this.clearOtpTimer();
          this.otpExpiresSeconds = 0;
          this.otpResendSeconds = 0;
          this.changeDetectorRef.markForCheck();

          this.clearOtpSuccessTimer();
          this.otpSuccessTimer = setTimeout(() => {
            this.otpSuccessTimer = null;
            if (
              requestId === this.otpVerifyRequestId &&
              invitationToken === this.invitationToken &&
              this.otpVerificationState === 'success'
            ) {
              this.loadInvitation(invitationToken);
            }
          }, 750);
        },
        error: (error) => {
          if (!this.isCurrentOtpVerification(requestId, invitationToken, otpCode)) {
            return;
          }

          this.verifyingOtp = false;
          this.otpVerificationState = 'error';
          this.otpVerificationMessage = error.error?.message
            ? '\u2715 ' + error.error.message
            : '';
          this.otpVerificationMessageKey = this.otpVerificationMessage
            ? ''
            : 'auth.invitation.verifyCodeFailed';
          this.changeDetectorRef.markForCheck();
        },
      });
  }

  private isCurrentOtpVerification(
    requestId: number,
    invitationToken: string,
    otpCode: string
  ): boolean {
    return (
      requestId === this.otpVerifyRequestId &&
      invitationToken === this.invitationToken &&
      otpCode === this.otpForm.controls.otpCode.value.trim()
    );
  }

  submit(): void {
    if (
      !this.invitation ||
      this.acceptanceForm.invalid ||
      this.submitting
    ) {
      this.acceptanceForm.markAllAsTouched();
      return;
    }

    const value = this.acceptanceForm.getRawValue();
    const request: AcceptInvitationRequest = {
      invitationToken: this.invitationToken,
      password: value.password,
    };

    if (!this.invitation.accountExists) {
      request.fullName = value.fullName.trim();
      request.phone = value.phone.trim();

      const email = value.email.trim();
      if (email) request.email = email;
    }

    this.submitting = true;
    this.errorMessage = '';
    this.errorMessageKey = '';

    this.invitationService
      .acceptInvitation(request, this.otpVerificationToken)
      .subscribe({
      next: (response) => {
        this.submitting = false;
        this.acceptedInvitation = response.data;
        this.clearOtpVerificationToken(this.invitationToken);
        this.otpVerificationToken = '';
        this.changeDetectorRef.markForCheck();
      },
      error: (error) => {
        this.submitting = false;
        if (error.status === 401 && this.invitation?.otpRequired) {
          this.clearOtpVerificationToken(this.invitationToken);
          this.otpVerificationToken = '';
          this.loadInvitation(this.invitationToken);
          this.otpErrorMessage = '';
          this.otpErrorMessageKey = 'auth.invitation.verificationExpired';
          return;
        }
        this.errorMessage = error.error?.message || '';
        this.errorMessageKey = this.errorMessage
          ? ''
          : 'auth.invitation.acceptFailed';
        this.changeDetectorRef.markForCheck();
      },
    });
  }

  useDifferentToken(): void {
    if (this.invitationToken) {
      this.clearOtpVerificationToken(this.invitationToken);
    }
    this.invitation = null;
    this.invitationGate = null;
    this.otpVerificationToken = '';
    this.invitationToken = '';
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.resetOtpState();
    this.acceptanceForm.reset();
    this.tokenForm.reset();

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { token: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private loadInvitation(token: string): void {
    this.invitation = null;
    this.invitationGate = null;
    this.acceptedInvitation = null;
    this.errorMessage = '';
    this.errorMessageKey = '';
    this.resetOtpState();

    if (!/^[0-9a-f]{64}$/i.test(token)) {
      this.errorMessage = '';
      this.errorMessageKey = 'auth.invitation.invalidLink';
      this.tokenForm.controls.token.markAsTouched();
      return;
    }

    if (this.invitationToken && this.invitationToken !== token) {
      this.otpVerificationToken = '';
    }
    this.invitationToken = token;
    this.loadingInvitation = true;

    this.otpVerificationToken =
      this.otpVerificationToken ||
      this.readOtpVerificationToken(token);

    this.invitationService
      .getInvitation(token, this.otpVerificationToken)
      .subscribe({
        next: (response) => {
          this.loadingInvitation = false;
          if ('church' in response.data) {
            this.invitation = response.data;
            this.invitationGate = null;
            this.configureAcceptanceForm(response.data);
          } else {
            this.invitation = null;
            this.invitationGate = response.data;
            if (this.otpVerificationToken) {
              this.clearOtpVerificationToken(token);
              this.otpVerificationToken = '';
              this.otpErrorMessage = '';
              this.otpErrorMessageKey =
                'auth.invitation.verificationExpired';
            }
          }
          this.changeDetectorRef.markForCheck();
        },
      error: (error) => {
        this.loadingInvitation = false;
        this.errorMessage = error.error?.message || '';
        this.errorMessageKey = this.errorMessage
          ? ''
          : 'auth.invitation.loadFailed';
        this.changeDetectorRef.markForCheck();
      },
    });
  }

  private configureAcceptanceForm(details: InvitationDetails): void {
    const controls = this.acceptanceForm.controls;

    this.acceptanceForm.reset({
      fullName: '',
      email: details.invitedEmail || '',
      phone: details.invitedPhone || '',
      password: '',
      confirmPassword: '',
    });

    if (details.accountExists) {
      controls.fullName.clearValidators();
      controls.email.clearValidators();
      controls.phone.clearValidators();
      controls.password.setValidators([
        Validators.required,
        Validators.maxLength(72),
      ]);
    } else {
      controls.fullName.setValidators([
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(150),
      ]);
      controls.email.setValidators([
        ...(details.invitedEmail ? [Validators.required] : []),
        Validators.email,
        Validators.maxLength(150),
      ]);
      controls.phone.setValidators([
        Validators.required,
        Validators.minLength(7),
        Validators.maxLength(20),
      ]);
      controls.password.setValidators([
        Validators.required,
        Validators.minLength(8),
        Validators.maxLength(72),
      ]);
    }

    controls.confirmPassword.setValidators([Validators.required]);

    Object.values(controls).forEach((control) =>
      control.updateValueAndValidity({ emitEvent: false })
    );
    this.acceptanceForm.updateValueAndValidity({ emitEvent: false });
  }

  private startOtpCountdowns(
    expiresInSeconds: number,
    resendAfterSeconds: number
  ): void {
    this.otpExpiresSeconds = Math.max(0, Math.floor(expiresInSeconds));
    this.otpResendSeconds = Math.max(0, Math.floor(resendAfterSeconds));
    this.clearOtpTimer();

    if (this.otpExpiresSeconds === 0 && this.otpResendSeconds === 0) {
      return;
    }

    this.otpTimer = setInterval(() => {
      const otpWasCountingDown = this.otpExpiresSeconds > 0;
      this.otpExpiresSeconds = Math.max(0, this.otpExpiresSeconds - 1);
      this.otpResendSeconds = Math.max(0, this.otpResendSeconds - 1);

      if (
        otpWasCountingDown &&
        this.otpExpiresSeconds === 0 &&
        this.otpSent &&
        this.otpVerificationState !== 'checking' &&
        this.otpVerificationState !== 'success'
      ) {
        this.otpMessage = '';
        this.otpMessageKey = '';
        this.otpErrorMessage = '';
        this.otpErrorMessageKey = '';
        this.otpVerificationState = 'error';
        this.otpVerificationMessage = '';
        this.otpVerificationMessageKey = 'auth.invitation.codeExpired';
      }

      if (this.otpExpiresSeconds === 0 && this.otpResendSeconds === 0) {
        this.clearOtpTimer();
      }
      this.changeDetectorRef.markForCheck();
    }, 1000);
  }

  private fillOtpDigits(digits: string, startIndex: number): void {
    const cleanDigits = digits.replace(/\D/g, '').slice(0, 6);
    let lastFilledIndex = startIndex;

    for (
      let offset = 0;
      offset < cleanDigits.length &&
      startIndex + offset < this.otpDigits.length;
      offset++
    ) {
      lastFilledIndex = startIndex + offset;
      this.otpDigits[lastFilledIndex] = cleanDigits[offset];
    }

    this.syncOtpCode();
    this.focusOtpDigit(
      Math.min(lastFilledIndex + 1, this.otpDigits.length - 1)
    );
  }

  private syncOtpCode(): void {
    const otpCode = this.otpDigits.join('');
    this.otpForm.controls.otpCode.setValue(otpCode);
    this.otpForm.controls.otpCode.updateValueAndValidity();

    if (
      this.otpVerificationState === 'error' &&
      otpCode !== this.lastAutoVerifiedOtpCode
    ) {
      this.otpVerificationState = 'idle';
      this.otpVerificationMessage = '';
      this.otpVerificationMessageKey = '';
      this.otpErrorMessage = '';
      this.otpErrorMessageKey = '';
    }

    if (
      /^[0-9]{6}$/.test(otpCode) &&
      otpCode !== this.lastAutoVerifiedOtpCode &&
      !this.verifyingOtp &&
      !this.sendingOtp &&
      this.otpVerificationState !== 'success'
    ) {
      this.verifyOtp();
    }
  }

  private clearOtpDigits(): void {
    this.otpDigits = Array.from({ length: 6 }, () => '');
    this.otpForm.reset();
    this.otpVerificationState = 'idle';
    this.otpVerificationMessage = '';
    this.otpVerificationMessageKey = '';
    this.lastAutoVerifiedOtpCode = '';
  }

  private focusOtpDigit(index: number): void {
    const input = this.otpDigitInputs?.get(index)?.nativeElement;
    input?.focus();
    input?.select();
  }

  private resetOtpState(): void {
    this.otpVerifyRequestId++;
    this.clearOtpTimer();
    this.clearOtpSuccessTimer();
    this.verifyOtpSubscription?.unsubscribe();
    this.sendingOtp = false;
    this.verifyingOtp = false;
    this.clearOtpDigits();
    this.otpSent = false;
    this.otpMessage = '';
    this.otpMessageKey = '';
    this.otpErrorMessage = '';
    this.otpErrorMessageKey = '';
    this.otpResendSeconds = 0;
    this.otpExpiresSeconds = 0;
  }


  private otpVerificationStorageKey(token: string): string {
    return `church-invitation-otp-verification:${token}`;
  }

  private readOtpVerificationToken(token: string): string {
    try {
      return (
        sessionStorage.getItem(this.otpVerificationStorageKey(token)) ||
        ''
      );
    } catch {
      return '';
    }
  }

  private storeOtpVerificationToken(token: string, proof: string): void {
    try {
      sessionStorage.setItem(
        this.otpVerificationStorageKey(token),
        proof
      );
    } catch {
      // The in-memory proof still works until the page is refreshed.
    }
  }

  private clearOtpVerificationToken(token: string): void {
    try {
      sessionStorage.removeItem(this.otpVerificationStorageKey(token));
    } catch {
      // Nothing else is needed if session storage is unavailable.
    }
  }

  private clearOtpTimer(): void {
    if (this.otpTimer) {
      clearInterval(this.otpTimer);
      this.otpTimer = null;
    }
  }

  private clearOtpSuccessTimer(): void {
    if (this.otpSuccessTimer) {
      clearTimeout(this.otpSuccessTimer);
      this.otpSuccessTimer = null;
    }
  }
}
