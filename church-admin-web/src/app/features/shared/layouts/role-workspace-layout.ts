import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import {
  ActivatedRoute,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';

import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { LanguageToggle } from '../../../core/i18n/language-toggle';

type WorkspaceRole = 'money_collector' | 'secretary' | 'content_creator';

interface WorkspaceNavigationItem {
  labelKey: string;
  icon: string;
  route: string;
}

interface WorkspaceConfig {
  role: WorkspaceRole;
  roleLabelKey: string;
  titleKey: string;
  descriptionKey: string;
  icon: string;
  accent: string;
  dashboardRoute: string;
  profileRoute: string;
  navigation: WorkspaceNavigationItem[];
}

const WORKSPACES: Record<WorkspaceRole, WorkspaceConfig> = {
  money_collector: {
    role: 'money_collector',
    roleLabelKey: 'menus.moneyCollector',
    titleKey: 'menus.financeWorkspace',
    descriptionKey: 'menus.financeWorkspaceDescription',
    icon: '◈',
    accent: '#0f766e',
    dashboardRoute: '/money-collector/dashboard',
    profileRoute: '/money-collector/profile',
    navigation: [
      {
        labelKey: 'menus.dashboard',
        icon: '⌂',
        route: '/money-collector/dashboard',
      },
      {
        labelKey: 'menus.contributions',
        icon: '◈',
        route: '/money-collector/contributions',
      },
      {
        labelKey: 'common.myProfile',
        icon: '◎',
        route: '/money-collector/profile',
      },
    ],
  },
  secretary: {
    role: 'secretary',
    roleLabelKey: 'menus.secretary',
    titleKey: 'menus.secretaryWorkspace',
    descriptionKey: 'menus.secretaryWorkspaceDescription',
    icon: '▤',
    accent: '#7c3aed',
    dashboardRoute: '/secretary/dashboard',
    profileRoute: '/secretary/profile',
    navigation: [
      {
        labelKey: 'menus.dashboard',
        icon: '⌂',
        route: '/secretary/dashboard',
      },
      {
        labelKey: 'menus.members',
        icon: '♙',
        route: '/secretary/members',
      },
      {
        labelKey: 'common.myProfile',
        icon: '◎',
        route: '/secretary/profile',
      },
    ],
  },
  content_creator: {
    role: 'content_creator',
    roleLabelKey: 'menus.contentCreator',
    titleKey: 'menus.contentWorkspace',
    descriptionKey: 'menus.contentWorkspaceDescription',
    icon: '✎',
    accent: '#4f46e5',
    dashboardRoute: '/content-creator/dashboard',
    profileRoute: '/content-creator/profile',
    navigation: [
      {
        labelKey: 'menus.dashboard',
        icon: '⌂',
        route: '/content-creator/dashboard',
      },
      {
        labelKey: 'menus.postsContent',
        icon: '▤',
        route: '/content-creator/posts',
      },
      {
        labelKey: 'menus.dailyVerse',
        icon: '✝',
        route: '/content-creator/daily-verses',
      },
      {
        labelKey: 'menus.events',
        icon: '▦',
        route: '/content-creator/events',
      },
      {
        labelKey: 'menus.mediaLibrary',
        icon: '▧',
        route: '/content-creator/media',
      },
      {
        labelKey: 'common.myProfile',
        icon: '◎',
        route: '/content-creator/profile',
      },
    ],
  },
};

@Component({
  selector: 'app-role-workspace-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    LanguageToggle,
  ],
  templateUrl: './role-workspace-layout.html',
  styleUrl: './role-workspace-layout.scss',
})
export class RoleWorkspaceLayout {
  readonly i18n = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  readonly user = this.authService.getCurrentUser();
  readonly membership = this.authService.getActiveMembership();
  readonly config: WorkspaceConfig;

  sidebarOpen = false;

  constructor() {
    const workspaceRole = this.route.snapshot.data[
      'workspaceRole'
    ] as WorkspaceRole;

    this.config = WORKSPACES[workspaceRole] ?? WORKSPACES.secretary;
  }

  get userInitials(): string {
    const name = this.user?.fullName?.trim() || 'User';

    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }

  closeSidebar(): void {
    this.sidebarOpen = false;
  }

  logout(): void {
    this.authService.logout();
    void this.router.navigateByUrl('/login');
  }
}
