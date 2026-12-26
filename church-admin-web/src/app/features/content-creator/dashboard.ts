import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { AuthService } from '../../core/service/auth.service';
import { LanguageService } from '../../core/i18n/language.service';
import {
  ChurchPost,
  ContentService,
} from '../../core/service/content.service';

@Component({
  selector: 'app-content-creator-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class ContentCreatorDashboard implements OnInit {
  readonly i18n = inject(LanguageService);
  private readonly cdr = inject(ChangeDetectorRef);

  loading = true;
  // Local messages are translation keys; server messages pass through.
  errorKey = '';
  error = '';

  churchId = '';

  totalPosts = 0;
  publishedPosts = 0;
  draftPosts = 0;
  archivedPosts = 0;

  recentPosts: ChurchPost[] = [];

  constructor(
    private authService: AuthService,
    private contentService: ContentService
  ) {}

  ngOnInit(): void {
    const membership = this.authService.getActiveMembership();

    if (!membership?.churchId) {
      this.errorKey = 'roles.contentDashboard.noChurchSelected';
      this.loading = false;
      return;
    }

    this.churchId = membership.churchId;
    this.loadDashboard();
  }

  loadDashboard(): void {
    this.loading = true;
    this.errorKey = '';
    this.error = '';

    forkJoin({
      recent: this.contentService.getPosts(this.churchId, 1, 5),
      published: this.contentService.getPosts(
        this.churchId,
        1,
        1,
        '',
        '',
        'published'
      ),
      draft: this.contentService.getPosts(
        this.churchId,
        1,
        1,
        '',
        '',
        'draft'
      ),
      archived: this.contentService.getPosts(
        this.churchId,
        1,
        1,
        '',
        '',
        'archived'
      ),
    }).subscribe({
      next: ({ recent, published, draft, archived }) => {
        this.totalPosts = recent.data.pagination.total;
        this.publishedPosts = published.data.pagination.total;
        this.draftPosts = draft.data.pagination.total;
        this.archivedPosts = archived.data.pagination.total;
        this.recentPosts = recent.data.posts ?? [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.error = error?.error?.message ?? '';
        this.errorKey = this.error
          ? ''
          : 'roles.contentDashboard.loadFailed';
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'published':
        return this.i18n.t('roles.contentDashboard.statusPublished');
      case 'draft':
        return this.i18n.t('roles.contentDashboard.statusDraft');
      case 'archived':
        return this.i18n.t('roles.contentDashboard.statusArchived');
      default:
        return status;
    }
  }

  typeLabel(type: string): string {
    switch (type) {
      case 'announcement':
        return this.i18n.t('roles.contentDashboard.typeAnnouncement');
      case 'event':
        return this.i18n.t('roles.contentDashboard.typeEvent');
      case 'news':
        return this.i18n.t('roles.contentDashboard.typeNews');
      case 'teaching':
        return this.i18n.t('roles.contentDashboard.typeTeaching');
      default:
        return type;
    }
  }
}
