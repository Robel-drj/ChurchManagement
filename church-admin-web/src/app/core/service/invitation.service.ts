import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface InvitationOtpGate {
  otpRequired: true;
  otpVerified: false;
  otpChannel: 'email';
  otpDestinationMasked: string | null;
  otpExpiresInSeconds: number;
  otpResendAfterSeconds: number;
  otpVerificationExpired?: boolean;
}

export interface InvitationDetails {
  church: {
    id: string;
    name: string;
  };
  invitedEmail: string | null;
  invitedPhone: string | null;
  expiresAt: string;
  accountExists: boolean;
  otpRequired: boolean;
  otpVerified: boolean;
  otpChannel?: 'email' | null;
  otpDestinationMasked?: string | null;
  otpExpiresInSeconds?: number | null;
  otpResendAfterSeconds?: number | null;
  otpVerificationExpiresInSeconds?: number;
}

export type InvitationDetailsData = InvitationOtpGate | InvitationDetails;

export interface SendInvitationOtpResponse {
  success: boolean;
  message: string;
  data: {
    otpRequired: true;
    otpVerified: false;
    otpChannel: 'email';
    otpDestinationMasked: string | null;
    otpExpiresInSeconds: number;
    otpResendAfterSeconds: number;
  };
}

export interface VerifyInvitationOtpResponse {
  success: boolean;
  message: string;
  data: {
    otpRequired: true;
    otpVerified: true;
    otpChannel: 'email';
    otpDestinationMasked: string | null;
    otpVerificationToken: string;
    otpVerificationExpiresInSeconds: number;
  };
}

export interface InvitationDetailsResponse {
  success: boolean;
  data: InvitationDetailsData;
}

export interface AcceptInvitationRequest {
  invitationToken: string;
  fullName?: string;
  email?: string;
  phone?: string;
  password: string;
}

export interface AcceptedInvitation {
  user: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string;
  };
  church: {
    id: string;
    name: string;
  };
  membershipId: string;
  role: 'church_admin';
  loginIdentifier: string;
}

export interface AcceptInvitationResponse {
  success: boolean;
  message: string;
  data: AcceptedInvitation;
}

@Injectable({
  providedIn: 'root',
})
export class InvitationService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'https://church-management-api-41mj.onrender.com/api/invitations';

  getInvitation(
    token: string,
    otpVerificationToken = ''
  ): Observable<InvitationDetailsResponse> {
    const headers = otpVerificationToken
      ? new HttpHeaders({
          'X-Invitation-Otp-Verification': otpVerificationToken,
        })
      : undefined;
    return this.http.get<InvitationDetailsResponse>(
      `${this.apiUrl}/${encodeURIComponent(token)}`,
      { headers }
    );
  }

  sendInvitationOtp(token: string): Observable<SendInvitationOtpResponse> {
    return this.http.post<SendInvitationOtpResponse>(`${this.apiUrl}/otp/send`, {
      invitationToken: token,
    });
  }

  verifyInvitationOtp(
    token: string,
    otpCode: string
  ): Observable<VerifyInvitationOtpResponse> {
    return this.http.post<VerifyInvitationOtpResponse>(
      `${this.apiUrl}/otp/verify`,
      {
        invitationToken: token,
        otpCode,
      }
    );
  }

  acceptInvitation(
    data: AcceptInvitationRequest,
    otpVerificationToken = ''
  ): Observable<AcceptInvitationResponse> {
    const headers = otpVerificationToken
      ? new HttpHeaders({
          'X-Invitation-Otp-Verification': otpVerificationToken,
        })
      : undefined;
    return this.http.post<AcceptInvitationResponse>(
      `${this.apiUrl}/accept`,
      data,
      { headers }
    );
  }
}
