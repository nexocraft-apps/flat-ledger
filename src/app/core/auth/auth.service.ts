import { isPlatformBrowser } from '@angular/common';
import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import {
  Auth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { BehaviorSubject } from 'rxjs';
import { Treasurer } from '../../models/treasurer.model';
import { TreasurersService } from '../../services/treasurers.service';
import { FIREBASE_AUTH } from '../firebase/firebase.providers';
import { AuthState } from './auth-state.model';

const initialAuthState: AuthState = {
  firebaseUser: null,
  treasurer: null,
  loading: true,
  error: null,
};

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth: Auth | null = inject(FIREBASE_AUTH);
  private readonly treasurersService = isPlatformBrowser(inject(PLATFORM_ID))
    ? inject(TreasurersService)
    : null;
  private readonly stateSubject = new BehaviorSubject<AuthState>(initialAuthState);
  private authRevision = 0;

  readonly state$ = this.stateSubject.asObservable();

  constructor() {
    if (!this.auth) {
      this.stateSubject.next({ ...initialAuthState, loading: false });
      return;
    }

    onAuthStateChanged(
      this.auth,
      (firebaseUser) => this.handleAuthChange(firebaseUser),
      (error) => {
        this.stateSubject.next({
          firebaseUser: null,
          treasurer: null,
          loading: false,
          error,
        });
      },
    );
  }

  get snapshot(): AuthState {
    return this.stateSubject.value;
  }

  async signInWithGoogle(): Promise<void> {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(this.requireAuth(), provider);
  }

  async signOut(): Promise<void> {
    await signOut(this.requireAuth());
  }

  private handleAuthChange(firebaseUser: FirebaseUser | null): void {
    const revision = ++this.authRevision;
    if (!firebaseUser) {
      this.stateSubject.next({
        firebaseUser: null,
        treasurer: null,
        loading: false,
        error: null,
      });
      return;
    }

    this.stateSubject.next({
      firebaseUser,
      treasurer: null,
      loading: true,
      error: null,
    });

    const treasurersService = this.treasurersService;
    if (!treasurersService) {
      this.stateSubject.next({
        firebaseUser,
        treasurer: null,
        loading: false,
        error: new Error('Treasurer access is only available in the browser.'),
      });
      return;
    }

    void this.loadTreasurer(firebaseUser, revision, treasurersService);
  }

  private async loadTreasurer(
    firebaseUser: FirebaseUser,
    revision: number,
    treasurersService: TreasurersService,
  ): Promise<void> {
    try {
      const treasurer = await treasurersService.getTreasurer(firebaseUser.uid);
      if (revision !== this.authRevision) {
        return;
      }

      this.stateSubject.next({
        firebaseUser,
        treasurer,
        loading: false,
        error: null,
      });
    } catch (error) {
      if (revision !== this.authRevision) {
        return;
      }
      this.stateSubject.next({
        firebaseUser,
        treasurer: null,
        loading: false,
        error: toError(error),
      });
    }
  }

  private requireAuth(): Auth {
    if (!this.auth) {
      throw new Error('Firebase Auth is unavailable outside the browser.');
    }
    return this.auth;
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
