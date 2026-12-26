import { Routes } from '@angular/router';
import { Login } from './features/auth/login/login';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { PlatformAdminLayout } from './features/platform-admin/layout/platform-admin-layout';
import { ChurchAdminLayout } from './features/church-admin/layouts/church-admin-layout';

export const routes: Routes = [
  {
    path: 'login',
    component: Login,
  },
  {
    path: 'accept-invitation',
    loadComponent: () =>
      import('./features/auth/accept-invitation/accept-invitation')
        .then((m) => m.AcceptInvitation),
  },

  // ---------------------------------------
  // AUTHENTICATION AND CONTEXT
  // ---------------------------------------

  {
    path: 'select-context',
    loadComponent: () =>
      import('./features/auth/select-context/select-context')
        .then((m) => m.SelectContext),
    canActivate: [authGuard],
  },

  {
    path: 'no-access',
    loadComponent: () =>
      import('./features/auth/no-access/no-access')
        .then((m) => m.NoAccess),
    canActivate: [authGuard],
  },

  // ---------------------------------------
  // PLATFORM ADMINISTRATION
  // ---------------------------------------

  {
    path: 'platform-admin',
    component: PlatformAdminLayout,
    canActivate: [authGuard, roleGuard('super_admin')],
    canActivateChild: [authGuard, roleGuard('super_admin')],
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/platform-admin/overview/overview')
            .then((m) => m.Overview),
      },
      {
        path: 'announcements',
        loadComponent: () =>
          import('./features/platform-admin/announcements/announcements')
            .then((m) => m.Announcements),
      },
      {
        path: 'subscriptions',
        loadComponent: () =>
          import('./features/platform-admin/subscriptions/subscriptions')
            .then((m) => m.Subscriptions),
      },
      {
        path: 'reports',
        loadComponent: () =>
          import('./features/platform-admin/reports/reports')
            .then((m) => m.Reports),
      },
      {
        path: 'audit-logs',
        loadComponent: () =>
          import('./features/platform-admin/audit-logs/audit-logs')
            .then((m) => m.AuditLogs),
      },
      {
        path: 'security',
        loadComponent: () =>
          import('./features/platform-admin/security/security')
            .then((m) => m.Security),
      },
      {
        path: 'system-status',
        loadComponent: () =>
          import('./features/platform-admin/system-status/system-status')
            .then((m) => m.SystemStatusPage),
      },
      {
        path: 'churches/new',
        loadComponent: () =>
          import('./features/platform-admin/register-church/register-church')
            .then((m) => m.RegisterChurch),
      },
      {
        path: 'churches',
        loadComponent: () =>
          import('./features/platform-admin/churches/churches')
            .then((m) => m.Churches),
      },
      {
        path: 'invitations',
        loadComponent: () =>
          import('./features/platform-admin/invitations/invitations')
            .then((m) => m.Invitations),
      },
      {
        path: 'churches/:churchId',
        loadComponent: () =>
          import('./features/platform-admin/church-detail/church-detail')
            .then((m) => m.ChurchDetailPage),
      },
    ],
  },

  // ---------------------------------------
  // CHURCH ADMIN
  // ---------------------------------------

  {
    path: 'church-admin',
    component: ChurchAdminLayout,
    canActivate: [authGuard, roleGuard('church_admin')],
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/church-admin/dashboard/dashboard')
            .then((m) => m.Dashboard),
      },
      {
        path: 'members',
        loadComponent: () =>
          import('./features/church-admin/members/members')
            .then((m) => m.Members),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/church-admin/profile/profile')
            .then((m) => m.Profile),
      },
      {
        path: 'my-profile',
        loadComponent: () =>
          import('./features/shared/profile/role-profile')
            .then((m) => m.RoleProfile),
      },
      {
        path: 'finance',
        children: [
          {
            path: '',
            redirectTo: 'contributions',
            pathMatch: 'full',
          },
          {
            path: 'contributions',
            loadComponent: () =>
              import('./features/church-admin/finance/contributions/contributions')
                .then((m) => m.Contributions),
          },
          {
            path: 'categories',
            loadComponent: () =>
              import('./features/church-admin/finance/categories/categories')
                .then((m) => m.Categories),
          },
          {
            path: 'payment-methods',
            loadComponent: () =>
              import('./features/church-admin/finance/payment-methods/payment-methods')
                .then((m) => m.PaymentMethods),
          },
          {
            path: 'adjustments',
            loadComponent: () =>
              import('./features/church-admin/finance/adjustments/adjustments')
                .then((m) => m.Adjustments),
          },
          {
            path: 'reports',
            loadComponent: () =>
              import('./features/church-admin/finance/reports/reports')
                .then((m) => m.Reports),
          },
        ],
      },
      {
        path: 'content',
        loadComponent: () =>
          import('./features/church-admin/content/content')
            .then((m) => m.Content),
      },
      {
        path: 'daily-verses',
        loadComponent: () =>
          import('./features/church-admin/daily-verses/daily-verses')
            .then((m) => m.DailyVerses),
        data: {
          title: 'Daily Verse',
          description: 'Add and manage the daily verse shown to members.',
        },
      },
      {
        path: 'password-reset-requests',
        loadComponent: () =>
          import('./features/church-admin/password-reset-requests/password-reset-requests')
            .then((m) => m.PasswordResetRequests),
        data: {
          title: 'Password Reset Requests',
          description: 'Approve member password reset requests.',
        },
      },
      {
        path: 'staff',
        loadComponent: () =>
          import('./features/church-admin/staff/staff')
            .then((m) => m.Staff),
      },
      {
        path: 'events',
        loadComponent: () =>
          import('./features/church-admin/events/events')
            .then((m) => m.Events),
        data: {
          title: 'Church Events',
          description: 'Create and manage church events.',
        },
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./features/church-admin/notifications/notifications')
            .then((m) => m.Notifications),
        data: {
          title: 'Notifications',
          description: 'Create and manage church notifications.',
        },
      },
      {
        path: 'media',
        loadComponent: () =>
          import('./features/church-admin/media/media')
            .then((m) => m.Media),
        data: {
          title: 'Media Library',
          description: 'Manage images and videos uploaded by your church.',
        },
      },
      {
        path: 'reports',
        loadComponent: () =>
          import('./features/church-admin/reports/reports')
            .then((m) => m.Reports),
      },
    ],
  },

  // ---------------------------------------
  // MONEY COLLECTOR
  // ---------------------------------------

  {
    path: 'money-collector',
    loadComponent: () =>
      import('./features/shared/layouts/role-workspace-layout')
        .then((m) => m.RoleWorkspaceLayout),
    canActivate: [authGuard, roleGuard('money_collector')],
    data: { workspaceRole: 'money_collector' },
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/money-collector/dashboard/dashboard')
            .then((m) => m.MoneyCollectorDashboard),
      },
      {
        path: 'contributions',
        loadComponent: () =>
          import('./features/church-admin/finance/contributions/contributions')
            .then((m) => m.Contributions),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/shared/profile/role-profile')
            .then((m) => m.RoleProfile),
      },
    ],
  },

  // ---------------------------------------
  // SECRETARY
  // ---------------------------------------

  {
    path: 'secretary',
    loadComponent: () =>
      import('./features/shared/layouts/role-workspace-layout')
        .then((m) => m.RoleWorkspaceLayout),
    canActivate: [authGuard, roleGuard('secretary')],
    data: { workspaceRole: 'secretary' },
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/secretary/dashboard/dashboard')
            .then((m) => m.SecretaryDashboard),
      },
      {
        path: 'members',
        loadComponent: () =>
          import('./features/church-admin/members/members')
            .then((m) => m.Members),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/shared/profile/role-profile')
            .then((m) => m.RoleProfile),
      },
    ],
  },

  // ---------------------------------------
  // CONTENT CREATOR
  // ---------------------------------------

  {
    path: 'content-creator',
    loadComponent: () =>
      import('./features/shared/layouts/role-workspace-layout')
        .then((m) => m.RoleWorkspaceLayout),
    canActivate: [authGuard, roleGuard('content_creator')],
    data: { workspaceRole: 'content_creator' },
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/content-creator/dashboard')
            .then((m) => m.ContentCreatorDashboard),
      },
      {
        path: 'posts',
        loadComponent: () =>
          import('./features/church-admin/content/content')
            .then((m) => m.Content),
      },
      {
        path: 'daily-verses',
        loadComponent: () =>
          import('./features/church-admin/daily-verses/daily-verses')
            .then((m) => m.DailyVerses),
      },
      {
        path: 'events',
        loadComponent: () =>
          import('./features/church-admin/events/events')
            .then((m) => m.Events),
      },
      {
        path: 'media',
        loadComponent: () =>
          import('./features/church-admin/media/media')
            .then((m) => m.Media),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/shared/profile/role-profile')
            .then((m) => m.RoleProfile),
      },
    ],
  },

  // ---------------------------------------
  // DEFAULT ROUTES
  // ---------------------------------------

  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full',
  },

  {
    path: '**',
    redirectTo: 'login',
  },
];
