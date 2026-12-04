import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { treasurerGuard } from './core/guards/treasurer.guard';

export const routes: Routes = [
  {
    path: 'sign-in',
    loadComponent: () => import('./pages/sign-in/sign-in.page').then((page) => page.SignInPage),
  },
  {
    path: 'treasurer',
    canActivate: [authGuard, treasurerGuard],
    loadComponent: () =>
      import('./pages/treasurer/treasurer.page').then((page) => page.TreasurerPage),
  },
  { path: 'payments/submit', redirectTo: 'treasurer' },
  {
    path: '',
    loadComponent: () =>
      import('./pages/dashboard/monthly-dashboard.page').then((page) => page.MonthlyDashboardPage),
  },
  { path: '**', redirectTo: '' },
];
