import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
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

import {
  AcceptedInvitation,
  AcceptInvitationRequest,
  InvitationDetails,
  InvitationOtpGate,
  InvitationService,
} from '../../../core/service/invitation.service';

function passwordsMatch(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password')?.value;
  const confirmation = control.get('confirmPassword')?.value;

  return password === confirmation ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-accept-invitation',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './accept-invitation.html',
  styleUrl: './accept-invitation.scss',
})
export class AcceptInvitation implements OnInit, OnDestroy {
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
  otpMessage = '';
  otpErrorMessage = '';
  otpResendSeconds = 0;
  otpExpiresSeconds = 0;
  errorMessage = '';
  private otpTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    const token =
      this.route.snapshot.queryParamMap.get('token')?.trim() || '';

    if (token) {
      this.tokenForm.controls.token.setValue(token);
      this.loadInvitation(token);
    }
  }

  ngOnDestroy(): void {
    this.clearOtpTimer();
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
      this.otpResendSeconds > 0
    ) {
      return;
    }

    this.sendingOtp = true;
    this.otpMessage = '';
    this.otpErrorMessage = '';

    this.invitationService.sendInvitationOtp(this.invitationToken).subscribe({
      next: (response) => {
        this.sendingOtp = false;
        this.otpSent = true;
        this.otpMessage =
          response.message ||
          'Verification code sent to the invited email address.';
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
        this.otpErrorMessage =
          error.error?.message ||
          'Unable to send the verification code. Please try again.';
        this.changeDetectorRef.markForCheck();
      },
    });
  }


  verifyOtp(): void {
    if (
      !this.invitationGate ||
      !this.invitationToken ||
      this.verifyingOtp ||
      this.otpForm.invalid
    ) {
      this.otpForm.markAllAsTouched();
      return;
    }

    this.verifyingOtp = true;
    this.otpMessage = '';
    this.otpErrorMessage = '';

    this.invitationService
      .verifyInvitationOtp(
        this.invitationToken,
        this.otpForm.controls.otpCode.value.trim()
      )
      .subscribe({
        next: (response) => {
          this.verifyingOtp = false;
          this.otpVerificationToken =
            response.data.otpVerificationToken;
          this.storeOtpVerificationToken(
            this.invitationToken,
            this.otpVerificationToken
          );
          this.clearOtpTimer();
          this.loadInvitation(this.invitationToken);
        },
        error: (error) => {
          this.verifyingOtp = false;
          this.otpErrorMessage =
            error.error?.message ||
            'Unable to verify the code. Please try again.';
          this.changeDetectorRef.markForCheck();
        },
      });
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
          this.otpErrorMessage =
            'Email verification expired. Request and verify a new code.';
          return;
        }
        this.errorMessage =
          error.error?.message ||
          'Unable to accept this invitation. Please try again.';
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
    this.resetOtpState();

    if (!/^[0-9a-f]{64}$/i.test(token)) {
      this.errorMessage =
        'This invitation link is invalid. Check the link or paste a valid token.';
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
              this.otpErrorMessage =
                'Email verification expired. Request and verify a new code.';
            }
          }
          this.changeDetectorRef.markForCheck();
        },
      error: (error) => {
        this.loadingInvitation = false;
        this.errorMessage =
          error.error?.message ||
          'Unable to load this invitation. It may no longer be valid.';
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
      this.otpExpiresSeconds = Math.max(0, this.otpExpiresSeconds - 1);
      this.otpResendSeconds = Math.max(0, this.otpResendSeconds - 1);

      if (this.otpExpiresSeconds === 0 && this.otpSent) {
        this.otpMessage = '';
        this.otpErrorMessage =
          'The verification code has expired. Request a new code.';
      }

      if (this.otpExpiresSeconds === 0 && this.otpResendSeconds === 0) {
        this.clearOtpTimer();
      }
      this.changeDetectorRef.markForCheck();
    }, 1000);
  }

  private resetOtpState(): void {
    this.clearOtpTimer();
    this.sendingOtp = false;
    this.verifyingOtp = false;
    this.otpForm.reset();
    this.otpSent = false;
    this.otpMessage = '';
    this.otpErrorMessage = '';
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
}
