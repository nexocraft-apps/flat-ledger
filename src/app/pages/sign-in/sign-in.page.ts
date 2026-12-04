import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FirebaseError } from 'firebase/app';
import { filter, firstValueFrom, take } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  imports: [RouterLink],
  selector: 'app-sign-in-page',
  styleUrl: './sign-in.page.css',
  templateUrl: './sign-in.page.html',
})
export class SignInPage implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly errorMessage = signal('');

  ngOnInit(): void {
    const reason = this.route.snapshot.queryParamMap.get('reason');
    if (reason === 'inactive') {
      this.errorMessage.set(
        'This treasurer account is inactive. Contact the account owner.',
      );
    } else if (reason === 'treasurer-required') {
      this.errorMessage.set(
        'This Google account is not authorized to use treasurer tools.',
      );
    }

    void this.redirectIfAlreadySignedIn();
  }

  async signInWithGoogle(): Promise<void> {
    this.errorMessage.set('');
    this.loading.set(true);
    try {
      await this.authService.signInWithGoogle();
      await this.completeSignIn();
    } catch (error) {
      this.errorMessage.set(authErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  private async completeSignIn(): Promise<void> {
    const state = await firstValueFrom(
      this.authService.state$.pipe(
        filter((authState) => !authState.loading && !!authState.firebaseUser),
        take(1),
      ),
    );

    if (state.error) {
      throw state.error;
    }
    if (!state.treasurer) {
      await this.authService.signOut();
      throw new SignInFlowError(
        'This Google account is not authorized to use treasurer tools.',
      );
    }
    if (!state.treasurer.isActive) {
      await this.authService.signOut();
      throw new SignInFlowError(
        'This treasurer account is inactive. Contact the account owner.',
      );
    }

    await this.router.navigateByUrl('/treasurer');
  }

  private async redirectIfAlreadySignedIn(): Promise<void> {
    const state = await firstValueFrom(
      this.authService.state$.pipe(
        filter((authState) => !authState.loading),
        take(1),
      ),
    );
    if (state.error) {
      this.errorMessage.set(authErrorMessage(state.error));
      return;
    }
    if (state.firebaseUser && state.treasurer?.isActive) {
      await this.router.navigateByUrl('/treasurer');
    } else if (state.firebaseUser) {
      await this.authService.signOut();
      this.errorMessage.set('This Google account is not authorized to use treasurer tools.');
    }
  }
}

function authErrorMessage(error: unknown): string {
  if (error instanceof SignInFlowError) {
    return error.message;
  }

  if (error instanceof FirebaseError) {
    if (error.code === 'auth/too-many-requests') {
      return 'There have been several sign-in attempts. Please wait a moment and try again.';
    }
    if (error.code === 'auth/network-request-failed') {
      return 'Could not connect. Check your internet connection and try again.';
    }
    if (
      error.code === 'auth/operation-not-allowed' ||
      error.code === 'auth/unauthorized-domain' ||
      error.code === 'auth/configuration-not-found'
    ) {
      return "Google sign-in is unavailable right now. Please contact your building's treasurer.";
    }
    if (error.code === 'auth/popup-closed-by-user') {
      return 'Google sign-in was cancelled. You can try again when ready.';
    }
    if (error.code === 'auth/popup-blocked') {
      return 'Your browser blocked the sign-in window. Allow popups for this site and try again.';
    }
    if (error.code === 'auth/account-exists-with-different-credential') {
      return "This Google account cannot access FlatLedger yet. Please contact your building's treasurer.";
    }
  }
  return "We could not complete Google sign-in. Please try again or contact your building's treasurer.";
}

class SignInFlowError extends Error {}
