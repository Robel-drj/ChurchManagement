import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface PasswordResetRequest {
  id: string;
  status: string;
  requestedAt: string;
  expiresAt: string;
  memberName: string;
  phone: string;
  memberNumber: string | null;
}

export interface PasswordResetRequestListResponse {
  success: boolean;
  message?: string;
  data: PasswordResetRequest[];
}

export interface PasswordResetApproveResponse {
  success: boolean;
  message?: string;
  data: { temporaryPassword: string };
}

@Injectable({
  providedIn: 'root',
})
export class PasswordResetRequestService {
  private readonly apiUrl = 'https://church-management-api-41mj.onrender.com/api/churches';

  constructor(private http: HttpClient) {}

  getRequests(churchId: string): Observable<PasswordResetRequestListResponse> {
    return this.http.get<PasswordResetRequestListResponse>(
      `${this.apiUrl}/${churchId}/password-reset-requests`
    );
  }

  approve(churchId: string, requestId: string): Observable<PasswordResetApproveResponse> {
    return this.http.post<PasswordResetApproveResponse>(
      `${this.apiUrl}/${churchId}/password-reset-requests/${requestId}/approve`,
      {}
    );
  }

  reject(churchId: string, requestId: string): Observable<{ success: boolean; message?: string }> {
    return this.http.post<{ success: boolean; message?: string }>(
      `${this.apiUrl}/${churchId}/password-reset-requests/${requestId}/reject`,
      {}
    );
  }
}
