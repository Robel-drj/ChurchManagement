import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

// Platform administration only. Nothing here exposes a church's internal
// records or counts of them.

export type ChurchStatus = 'pending' | 'active' | 'suspended' | 'archived';
export type ChurchAttentionFilter =
  | 'pending' | 'no-accepted-admin' | 'suspended' | 'archived'
  | 'subscription-expiring' | 'subscription-overdue';

export interface PlatformChurch {
  id: string;
  church_name: string;
  church_code: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
  status: ChurchStatus;
  archive_reason?: string | null;
  archived_at?: string | null;
  previous_status?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NeedsAttentionCounts {
  pendingChurches: number;
  noAcceptedAdmin: number;
  expiringInvitations: number;
  expiredInvitations: number;
  suspendedChurches: number;
  archivedChurches: number;
  subscriptionExpiring: number;
  subscriptionOverdue: number;
}

export interface DashboardSummary {
  totalChurches: number;
  activeChurches: number;
  pendingChurches: number;
  suspendedChurches: number;
  archivedChurches: number;
  pendingInvitations: number;
  expiringSoonInvitations: number;
  expiredInvitations: number;
  churchesWithoutAcceptedAdmin: number;
  newChurchesThisMonth: number;
  registrationSeries: { month: string; count: number }[];
  recentPlatformActivity: PlatformAuditLog[];
  needsAttention: Partial<NeedsAttentionCounts> | null;
  migrationRequired?: boolean;
}

export interface Pagination {
  limit: number;
  offset: number;
  total?: number;
  returned: number;
  totalPages?: number;
  hasMore?: boolean;
}

export interface ChurchListResponse {
  success: boolean;
  data: PlatformChurch[];
  pagination: Pagination;
}

/** Sanitized audit row: the actor is described by role only. */
export interface PlatformAuditLog {
  id: string;
  churchId?: string | null;
  church_id?: string | null;
  actorLabel?: string | null;
  action: string;
  entityType?: string | null;
  entity_type?: string | null;
  entityId?: string | null;
  entity_id?: string | null;
  details: Record<string, unknown> | null;
  ipAddress?: string | null;
  ip_address?: string | null;
  createdAt?: string;
  created_at?: string;
  churchName?: string | null;
  church_name?: string | null;
}

export interface AuditLogsResponse {
  success: boolean;
  data: PlatformAuditLog[];
  pagination: Pagination & { total: number };
}

export interface InvitationSummary {
  total?: number;
  pending?: number;
  accepted?: number;
  expired?: number;
  revoked?: number;
  expiringSoon?: number;
  hasAcceptedAdmin?: boolean;
}

export interface ChurchDetail extends PlatformChurch {
  latestInvitation?: ChurchInvitation | null;
  invitationSummary?: InvitationSummary | null;
  subscription?: ChurchSubscription | null;
  hasAcceptedAdmin?: boolean;
  has_accepted_admin?: boolean;
  latestInvitationStatus?: string | null;
  latest_invitation_status?: string | null;
  latestInvitationExpiresAt?: string | null;
  latest_invitation_expires_at?: string | null;
  latest_invitation_created_at?: string | null;
}

export interface ChurchResponse {
  success: boolean;
  message?: string;
  data:
    | ChurchDetail
    | {
        church: ChurchDetail;
        latestInvitation?: ChurchInvitation | null;
        invitationSummary?: InvitationSummary | null;
        subscription?: ChurchSubscription | null;
        rolesCreated?: string[];
        permissionsCreated?: number;
      };
}

export interface SummaryResponse {
  success: boolean;
  data: DashboardSummary;
}

export interface NeedsAttentionItem {
  id?: string;
  churchId?: string;
  church_id?: string;
  church_name?: string;
  churchName?: string;
  church_code?: string;
  status?: string;
  invited_email?: string | null;
  expires_at?: string;
  created_at?: string;
  ends_at?: string | null;
  renewal_at?: string | null;
  plan_name?: string | null;
  [key: string]: unknown;
}

export interface NeedsAttention {
  counts: NeedsAttentionCounts;
  items?: Record<keyof NeedsAttentionCounts, NeedsAttentionItem[]>;
  categories?: Record<
    keyof NeedsAttentionCounts,
    { count: number; items: NeedsAttentionItem[] }
  >;
  migrationRequired?: boolean;
}

export interface NeedsAttentionResponse {
  success: boolean;
  data: NeedsAttention;
}

export type InvitationStatus =
  | 'pending' | 'accepted' | 'revoked' | 'expired' | 'expiring-soon';

export interface ChurchInvitation {
  id: string;
  church_id: string;
  church_name: string;
  church_code?: string | null;
  invited_email: string | null;
  invited_phone: string | null;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
  role_name: string | null;
}

export interface InvitationResponse {
  success: boolean;
  message?: string;
  data: {
    churchName?: string;
    invitation: ChurchInvitation;
    invitationToken?: string;
  };
}

export interface InvitationListResponse {
  success: boolean;
  data: ChurchInvitation[];
  pagination?: Pagination;
}

export type AnnouncementPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface PlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  priority: AnnouncementPriority;
  target_type: 'all' | 'selected';
  targetChurches?: { id: string; church_name: string; church_code: string }[];
  starts_at: string | null;
  ends_at: string | null;
  status: 'active' | 'archived';
  derivedStatus?: string;
  created_at: string;
}

export interface AnnouncementListResponse {
  success: boolean;
  data: PlatformAnnouncement[] | { items: PlatformAnnouncement[] };
  pagination?: Pagination;
}

export interface AnnouncementResponse {
  success: boolean;
  message?: string;
  data: PlatformAnnouncement;
}

export interface ChurchAnnouncement {
  id: string;
  title: string;
  body: string;
  priority: AnnouncementPriority;
  starts_at?: string | null;
  ends_at?: string | null;
  created_at?: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string | null;
  price: number | string;
  currency: string;
  billing_period: 'monthly' | 'quarterly' | 'yearly';
  trial_days: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type SubscriptionStatus =
  | 'trial' | 'active' | 'past_due' | 'cancelled' | 'expired';

export interface ChurchSubscription {
  id: string;
  church_id: string;
  church_name?: string | null;
  church_code?: string | null;
  plan_id: string;
  plan_name?: string | null;
  price?: number | string | null;
  currency?: string | null;
  billing_period?: string | null;
  status: SubscriptionStatus;
  effective_status?: string;
  effectiveStatus?: string;
  planName?: string | null;
  planId?: string;
  startsAt?: string;
  endsAt?: string | null;
  renewalAt?: string | null;
  trialEndsAt?: string | null;
  starts_at: string;
  ends_at: string | null;
  renewal_at: string | null;
  trial_ends_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type InvoiceStatus = 'unpaid' | 'paid' | 'void';

export interface SubscriptionInvoice {
  id: string;
  subscription_id: string;
  church_id: string;
  church_name?: string | null;
  church_code?: string | null;
  plan_name?: string | null;
  invoice_number: string;
  amount: number | string;
  currency: string;
  status: InvoiceStatus;
  effective_status?: string;
  issued_at: string;
  due_at: string | null;
  paid_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListResponse<T> {
  success: boolean;
  message?: string;
  data: T[] | { items: T[] };
  pagination?: Pagination;
}

export interface ItemResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface PlatformSession {
  id: string;
  created_at: string;
  expires_at: string;
  ip_address: string | null;
  user_agent: string | null;
  revoked_at: string | null;
  status?: string;
  state?: string;
  isCurrent?: boolean;
  current?: boolean;
}

export interface SecurityAlert {
  type?: string;
  severity?: string;
  message?: string;
  count?: number;
}

export interface SecurityOverview {
  sessions: PlatformSession[];
  loginEvents?: PlatformAuditLog[];
  events?: PlatformAuditLog[];
  alerts:
    | { failedLoginsLast7Days: number; activeSessions: number }
    | SecurityAlert[];
  summary?: {
    failedLoginsLast7Days: number;
    activeSessionCount?: number;
    activeSessions?: number;
    distinctIpsLast30Days?: number;
  };
  actions?: PlatformAuditLog[];
  migrationRequired?: boolean;
}

export interface SystemStatus {
  api?: string | boolean;
  apiStatus?: string;
  status?: string;
  database?: string | boolean;
  databaseStatus?: string;
  databaseConnected?: boolean;
  otpConfigured?: boolean;
  otpEnabled?: boolean;
  emailOtpConfigured?: boolean;
  brevoConfigured?: boolean;
  emailProviderConfigured?: boolean;
  emailProvider?: string;
  version?: string;
  environment?: string;
  serverTime?: string;
  migrationRequired?: boolean;
  [key: string]: unknown;
}

export type ReportKind =
  | 'churches' | 'invitations' | 'audit-logs' | 'subscriptions' | 'invoices';

export type QueryValue = string | number | boolean | null | undefined;

@Injectable({ providedIn: 'root' })
export class PlatformService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl =
    'https://church-management-api-41mj.onrender.com/api/platform';
  private readonly churchesApiUrl =
    'https://church-management-api-41mj.onrender.com/api/churches';

  private params(values: Record<string, QueryValue>): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(values)) {
      if (value === null || value === undefined) continue;
      const text = String(value).trim();
      if (text) params = params.set(key, text);
    }
    return params;
  }

  getDashboardSummary(): Observable<SummaryResponse> {
    return this.http.get<SummaryResponse>(`${this.apiUrl}/dashboard-summary`);
  }

  getOverview(): Observable<SummaryResponse> {
    return this.getDashboardSummary();
  }

  getNeedsAttention(): Observable<NeedsAttentionResponse> {
    return this.http.get<NeedsAttentionResponse>(`${this.apiUrl}/needs-attention`);
  }

  getSystemStatus(): Observable<ItemResponse<SystemStatus>> {
    return this.http.get<ItemResponse<SystemStatus>>(`${this.apiUrl}/system-status`);
  }

  getChurches(
    status?: ChurchStatus | '',
    search = '',
    limit = 20,
    offset = 0,
    attention: ChurchAttentionFilter | '' = '',
  ): Observable<ChurchListResponse> {
    return this.http.get<ChurchListResponse>(`${this.apiUrl}/churches`, {
      params: this.params({ status, search, limit, offset, attention }),
    });
  }

  getChurch(churchId: string): Observable<ChurchResponse> {
    return this.http.get<ChurchResponse>(`${this.apiUrl}/churches/${churchId}`);
  }

  registerChurch(data: {
    churchName: string;
    address?: string;
    phone?: string;
    email?: string;
    logoUrl?: string;
  }): Observable<ChurchResponse> {
    return this.http.post<ChurchResponse>(`${this.apiUrl}/churches`, data);
  }

  updateChurch(
    churchId: string,
    data: Partial<{
      churchName: string;
      address: string;
      phone: string;
      email: string;
      logoUrl: string;
    }>,
  ): Observable<ChurchResponse> {
    return this.http.patch<ChurchResponse>(
      `${this.apiUrl}/churches/${churchId}`,
      data,
    );
  }

  changeChurchStatus(
    churchId: string,
    status: 'active' | 'suspended',
  ): Observable<ChurchResponse> {
    return this.http.patch<ChurchResponse>(
      `${this.apiUrl}/churches/${churchId}/status`,
      { status },
    );
  }

  archiveChurch(churchId: string, reason: string): Observable<ChurchResponse> {
    return this.http.post<ChurchResponse>(
      `${this.apiUrl}/churches/${churchId}/archive`,
      { reason },
    );
  }

  restoreChurch(churchId: string): Observable<ChurchResponse> {
    return this.http.post<ChurchResponse>(
      `${this.apiUrl}/churches/${churchId}/restore`,
      {},
    );
  }

  getAllInvitations(
    filters: {
      search?: string;
      status?: InvitationStatus | '';
      churchId?: string;
      limit?: number;
      offset?: number;
    } = {},
  ): Observable<InvitationListResponse> {
    return this.http.get<InvitationListResponse>(`${this.apiUrl}/invitations`, {
      params: this.params({
        search: filters.search,
        status: filters.status,
        churchId: filters.churchId,
        limit: filters.limit ?? 20,
        offset: filters.offset ?? 0,
      }),
    });
  }

  getInvitations(churchId: string): Observable<InvitationListResponse> {
    return this.http.get<InvitationListResponse>(
      `${this.apiUrl}/churches/${churchId}/invitations`,
    );
  }

  createInvitation(
    churchId: string,
    data: { invitedEmail: string; invitedPhone?: string },
  ): Observable<InvitationResponse> {
    return this.http.post<InvitationResponse>(
      `${this.apiUrl}/churches/${churchId}/invitations`,
      data,
    );
  }

  revokeInvitation(
    churchId: string,
    invitationId: string,
  ): Observable<InvitationResponse> {
    return this.http.post<InvitationResponse>(
      `${this.apiUrl}/churches/${churchId}/invitations/${invitationId}/revoke`,
      {},
    );
  }

  regenerateInvitation(
    churchId: string,
    invitationId: string,
  ): Observable<InvitationResponse> {
    return this.http.post<InvitationResponse>(
      `${this.apiUrl}/churches/${churchId}/invitations/${invitationId}/regenerate`,
      {},
    );
  }

  getAnnouncements(
    filters: {
      search?: string;
      status?: string;
      priority?: string;
      limit?: number;
      offset?: number;
    } = {},
  ): Observable<AnnouncementListResponse> {
    return this.http.get<AnnouncementListResponse>(`${this.apiUrl}/announcements`, {
      params: this.params({
        search: filters.search,
        status: filters.status,
        priority: filters.priority,
        limit: filters.limit ?? 50,
        offset: filters.offset ?? 0,
      }),
    });
  }

  createAnnouncement(data: {
    title: string;
    body: string;
    priority: AnnouncementPriority;
    targetType: 'all' | 'selected';
    targetChurchIds?: string[];
    startsAt?: string | null;
    endsAt?: string | null;
  }): Observable<AnnouncementResponse> {
    return this.http.post<AnnouncementResponse>(`${this.apiUrl}/announcements`, data);
  }


  archiveAnnouncement(announcementId: string): Observable<AnnouncementResponse> {
    return this.http.patch<AnnouncementResponse>(
      `${this.apiUrl}/announcements/${announcementId}/archive`,
      {},
    );
  }

  getChurchAnnouncements(
    churchId: string,
  ): Observable<{ success: boolean; data: ChurchAnnouncement[] }> {
    return this.http.get<{ success: boolean; data: ChurchAnnouncement[] }>(
      `${this.churchesApiUrl}/${churchId}/platform-announcements`,
    );
  }

  getSubscriptionPlans(
    filters: { search?: string; limit?: number; offset?: number } = {},
  ): Observable<ListResponse<SubscriptionPlan>> {
    return this.http.get<ListResponse<SubscriptionPlan>>(
      `${this.apiUrl}/subscription-plans`,
      {
        params: this.params({
          search: filters.search,
          includeInactive: true,
          limit: filters.limit ?? 100,
          offset: filters.offset ?? 0,
        }),
      },
    );
  }

  createSubscriptionPlan(data: {
    name: string;
    description?: string;
    price: number;
    currency: string;
    billingPeriod: string;
    trialDays: number;
    isActive: boolean;
  }): Observable<ItemResponse<SubscriptionPlan>> {
    return this.http.post<ItemResponse<SubscriptionPlan>>(
      `${this.apiUrl}/subscription-plans`,
      data,
    );
  }

  updateSubscriptionPlan(
    planId: string,
    data: Partial<{
      name: string;
      description: string;
      price: number;
      currency: string;
      billingPeriod: string;
      trialDays: number;
      isActive: boolean;
    }>,
  ): Observable<ItemResponse<SubscriptionPlan>> {
    return this.http.patch<ItemResponse<SubscriptionPlan>>(
      `${this.apiUrl}/subscription-plans/${planId}`,
      data,
    );
  }

  getSubscriptions(
    filters: {
      search?: string;
      status?: string;
      churchId?: string;
      planId?: string;
      limit?: number;
      offset?: number;
    } = {},
  ): Observable<ListResponse<ChurchSubscription>> {
    return this.http.get<ListResponse<ChurchSubscription>>(
      `${this.apiUrl}/subscriptions`,
      {
        params: this.params({
          search: filters.search,
          status: filters.status,
          churchId: filters.churchId,
          planId: filters.planId,
          limit: filters.limit ?? 50,
          offset: filters.offset ?? 0,
        }),
      },
    );
  }

  assignSubscription(data: {
    churchId: string;
    planId: string;
    status: SubscriptionStatus;
    startsAt?: string | null;
    endsAt?: string | null;
    renewalAt?: string | null;
    trialEndsAt?: string | null;
    notes?: string;
  }): Observable<ItemResponse<ChurchSubscription>> {
    return this.http.post<ItemResponse<ChurchSubscription>>(
      `${this.apiUrl}/subscriptions`,
      data,
    );
  }

  updateSubscription(
    subscriptionId: string,
    data: Partial<{
      planId: string;
      status: SubscriptionStatus;
      startsAt: string | null;
      endsAt: string | null;
      renewalAt: string | null;
      trialEndsAt: string | null;
      notes: string;
    }>,
  ): Observable<ItemResponse<ChurchSubscription>> {
    return this.http.patch<ItemResponse<ChurchSubscription>>(
      `${this.apiUrl}/subscriptions/${subscriptionId}`,
      data,
    );
  }

  getInvoices(
    filters: {
      search?: string;
      status?: string;
      churchId?: string;
      subscriptionId?: string;
      limit?: number;
      offset?: number;
    } = {},
  ): Observable<ListResponse<SubscriptionInvoice>> {
    return this.http.get<ListResponse<SubscriptionInvoice>>(
      `${this.apiUrl}/subscription-invoices`,
      {
        params: this.params({
          search: filters.search,
          status: filters.status,
          churchId: filters.churchId,
          subscriptionId: filters.subscriptionId,
          limit: filters.limit ?? 50,
          offset: filters.offset ?? 0,
        }),
      },
    );
  }

  createInvoice(data: {
    subscriptionId: string;
    churchId?: string;
    invoiceNumber?: string;
    amount?: number;
    currency?: string;
    dueAt?: string | null;
    notes?: string;
  }): Observable<ItemResponse<SubscriptionInvoice>> {
    return this.http.post<ItemResponse<SubscriptionInvoice>>(
      `${this.apiUrl}/subscription-invoices`,
      data,
    );
  }

  updateInvoiceStatus(
    invoiceId: string,
    status: InvoiceStatus,
  ): Observable<ItemResponse<SubscriptionInvoice>> {
    return this.http.patch<ItemResponse<SubscriptionInvoice>>(
      `${this.apiUrl}/subscription-invoices/${invoiceId}`,
      { status },
    );
  }

  getSecurityOverview(): Observable<ItemResponse<SecurityOverview>> {
    return this.http.get<ItemResponse<SecurityOverview>>(
      `${this.apiUrl}/security/overview`,
    );
  }

  revokeSession(
    sessionId: string,
    currentRefreshToken: string,
  ): Observable<ItemResponse<unknown>> {
    return this.http.post<ItemResponse<unknown>>(
      `${this.apiUrl}/security/sessions/${sessionId}/revoke`,
      { currentRefreshToken },
    );
  }

  revokeOtherSessions(
    currentRefreshToken: string,
  ): Observable<ItemResponse<unknown>> {
    return this.http.post<ItemResponse<unknown>>(
      `${this.apiUrl}/security/sessions/revoke-others`,
      { currentRefreshToken },
    );
  }

  getAuditLogs(
    limit = 20,
    offset = 0,
    search = '',
    action = '',
    extra: { churchId?: string; dateFrom?: string; dateTo?: string } = {},
  ): Observable<AuditLogsResponse> {
    return this.http.get<AuditLogsResponse>(`${this.apiUrl}/audit-logs`, {
      params: this.params({
        limit,
        offset,
        search,
        action,
        churchId: extra.churchId,
        dateFrom: extra.dateFrom,
        dateTo: extra.dateTo,
      }),
    });
  }

  downloadReport(
    kind: ReportKind,
    filters: Record<string, QueryValue> = {},
  ): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/reports/${kind}.csv`, {
      params: this.params(filters),
      responseType: 'blob',
    });
  }
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function listItems<T>(
  data: T[] | { items: T[] } | null | undefined,
): T[] {
  if (Array.isArray(data)) return data;
  return data?.items ?? [];
}
