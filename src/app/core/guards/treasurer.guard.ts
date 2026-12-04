import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { firstValueFrom, filter, take } from 'rxjs';
import { AuthService } from '../auth/auth.service';

export const treasurerGuard: CanActivateFn = async () => {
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
  if (!authState.firebaseUser) {
    return router.createUrlTree(['/sign-in']);
  }
  if (!authState.treasurer?.isActive) {
    return router.createUrlTree(['/sign-in'], {
      queryParams: { reason: 'treasurer-required' },
    });
  }

  return true;
};
