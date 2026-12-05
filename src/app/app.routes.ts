import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'sign-in',
    loadComponent: () => import('./pages/sign-in/sign-in.page').then((page) => page.SignInPage),
  },
  { path: 'treasurer', redirectTo: '' },
  { path: 'payments/submit', redirectTo: '' },
  {
    path: '',
    loadComponent: () =>
      import('./pages/dashboard/monthly-dashboard.page').then((page) => page.MonthlyDashboardPage),
  },
  { path: '**', redirectTo: '' },
];
