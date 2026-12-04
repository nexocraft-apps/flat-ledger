import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { firstValueFrom, filter, take } from 'rxjs';
import { AuthService } from '../auth/auth.service';

export const authGuard: CanActivateFn = async (_route, routeState) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const authState = await firstValueFrom(
    authService.state$.pipe(
      filter((state) => !state.loading),
      take(1),
    ),
  );

  if (authState.error) {
    throw authState.error;
  }

  return authState.firebaseUser
    ? true
    : router.createUrlTree(['/sign-in'], {
        queryParams: { returnUrl: routeState.url },
      });
};
