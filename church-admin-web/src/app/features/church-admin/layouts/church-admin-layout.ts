import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import {
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';

import { AuthService } from '../../../core/service/auth.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { LanguageToggle } from '../../../core/i18n/language-toggle';
import {
  ChurchAnnouncement,
  PlatformService,
} from '../../../core/service/platform.service';

@Component({
  selector: 'app-church-admin-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    LanguageToggle,
  ],
  templateUrl: './church-admin-layout.html',
  styleUrl: './church-admin-layout.scss',
})
export class ChurchAdminLayout implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly platformService = inject(PlatformService);
  private readonly cdr = inject(ChangeDetectorRef);

  announcements: ChurchAnnouncement[] = [];

  ngOnInit(): void {
    this.loadAnnouncements();
  }

  private loadAnnouncements(): void {
    const churchId = this.authService.getActiveMembership()?.churchId;
    if (!churchId) return;
    this.platformService.getChurchAnnouncements(churchId).subscribe({
      next: (response) => {
        this.announcements = (response.data ?? []).filter(
          (announcement) => !this.isDismissed(announcement.id),
        );
        this.cdr.markForCheck();
      },
      error: () => {
        // Announcements are optional: fail silently.
        this.announcements = [];
      },
    });
  }

  private isDismissed(announcementId: string): boolean {
    try {
      return sessionStorage.getItem(`dismissedAnnouncement:${announcementId}`) === '1';
    } catch {
      return false;
    }
  }

  dismissAnnouncement(announcement: ChurchAnnouncement): void {
    try {
      sessionStorage.setItem(`dismissedAnnouncement:${announcement.id}`, '1');
    } catch {
      // Dismiss for this view even if storage is unavailable.
    }
    this.announcements = this.announcements.filter(
      (item) => item.id !== announcement.id,
    );
    this.cdr.markForCheck();
  }

  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly user = this.authService.getCurrentUser();
  readonly canSwitchWorkspace = this.authService.hasMultipleWorkspaces(
    this.user
  );

  sidebarOpen = false;

  menuGroups = [
    {
      titleKey: 'menus.mainMenu',
      items: [
        {
          labelKey: 'menus.dashboard',
          icon: '⌂',
          route: '/church-admin/dashboard',
        },
      ],
    },
    {
      titleKey: 'menus.churchManagement',
      items: [
        {
          labelKey: 'menus.members',
          icon: '♙',
          route: '/church-admin/members',
        },
        {
          labelKey: 'menus.passwordResetRequests',
          icon: '⚿',
          route: '/church-admin/password-reset-requests',
        },
        {
          labelKey: 'menus.staffRoles',
          icon: '♟',
          route: '/church-admin/staff',
        },
        {
          labelKey: 'menus.churchProfile',
          icon: '▣',
          route: '/church-admin/profile',
        },
      ],
    },
    {
      titleKey: 'menus.finance',
      items: [
        {
          labelKey: 'menus.contributions',
          icon: '◈',
          route: '/church-admin/finance/contributions',
        },
        {
          labelKey: 'menus.categories',
          icon: '☷',
          route: '/church-admin/finance/categories',
        },
        {
          labelKey: 'menus.paymentMethods',
          icon: '▤',
          route: '/church-admin/finance/payment-methods',
        },
        {
          labelKey: 'menus.adjustments',
          icon: '↔',
          route: '/church-admin/finance/adjustments',
        },
        {
          labelKey: 'menus.financialReports',
          icon: '▥',
          route: '/church-admin/finance/reports',
        },
      ],
    },
    {
      titleKey: 'menus.contentActivities',
      items: [
        {
          labelKey: 'menus.postsContent',
          icon: '▤',
          route: '/church-admin/content',
        },
        {
          labelKey: 'menus.dailyVerse',
          icon: '✝',
          route: '/church-admin/daily-verses',
        },
        {
          labelKey: 'menus.events',
          icon: '▦',
          route: '/church-admin/events',
        },
        {
          labelKey: 'menus.notifications',
          icon: '♢',
          route: '/church-admin/notifications',
        },
        {
          labelKey: 'menus.mediaLibrary',
          icon: '▧',
          route: '/church-admin/media',
        },
      ],
    },
    {
      titleKey: 'menus.insights',
      items: [
        {
          labelKey: 'menus.reports',
          icon: '▥',
          route: '/church-admin/reports',
        },
      ],
    },
  ];

  closeSidebar(): void {
    this.sidebarOpen = false;
  }

  get userInitials(): string {
    const name = this.user?.fullName?.trim() || 'Church Admin';

    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }

  logout(): void {
    this.authService.logout();
    void this.router.navigateByUrl('/login');
  }
}
