import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  NavigationError,
  provideRouter,
  Router,
} from '@angular/router';
import { routes } from './app.routes';
import {
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { authInterceptor } from './core/interceptors/auth-interceptor';

const CHUNK_RELOAD_KEY = 'chunkReloadAttemptedAt';
const CHUNK_RELOAD_WINDOW_MS = 60_000;
const CHUNK_ERROR_PATTERN =
  /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

/**
 * After a new deployment, an already-open tab can hold references to old
 * lazy-loaded chunks that no longer exist. Reload once to pick up the new
 * build; the sessionStorage timestamp prevents a reload loop if the chunk
 * still fails (at most one automatic reload per minute).
 */
function recoverFromChunkLoadErrors(): void {
  const router = inject(Router);

  const maybeReload = (error: unknown): void => {
    const message =
      error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
    if (!CHUNK_ERROR_PATTERN.test(message)) return;

    try {
      const lastAttempt = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0);
      if (Date.now() - lastAttempt < CHUNK_RELOAD_WINDOW_MS) return;
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
    } catch {
      // Storage unavailable: still allow a single reload attempt.
    }
    window.location.reload();
  };

  router.events.subscribe((event) => {
    if (event instanceof NavigationError) {
      maybeReload(event.error);
    }
  });

  window.addEventListener('error', (event) => maybeReload(event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) => maybeReload(event.reason));
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAppInitializer(recoverFromChunkLoadErrors),
  ],
};
