import { isPlatformBrowser } from '@angular/common';
import {
  InjectionToken,
  PLATFORM_ID,
  Provider,
  inject,
} from '@angular/core';
import {
  FirebaseApp,
  getApps,
  initializeApp,
} from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import { firebaseConfig } from './firebase.config';

export const FIREBASE_APP = new InjectionToken<FirebaseApp>('FIREBASE_APP');
export const FIREBASE_AUTH = new InjectionToken<Auth | null>('FIREBASE_AUTH');
export const FIRESTORE = new InjectionToken<Firestore>('FIRESTORE');

function createFirebaseApp(): FirebaseApp {
  const requiredConfig = [
    'apiKey',
    'authDomain',
    'projectId',
    'appId',
  ] as const;
  const missingConfig = requiredConfig.filter((key) => !firebaseConfig[key]);

  if (missingConfig.length > 0) {
    throw new Error(
      `Firebase configuration is incomplete. Set ${missingConfig.join(', ')} in firebase.config.ts.`,
    );
  }

  const defaultApp = getApps().find((app) => app.name === '[DEFAULT]');
  return defaultApp ?? initializeApp(firebaseConfig);
}

export const firebaseProviders: Provider[] = [
  {
    provide: FIREBASE_APP,
    useFactory: createFirebaseApp,
  },
  {
    provide: FIREBASE_AUTH,
    useFactory: () =>
      isPlatformBrowser(inject(PLATFORM_ID))
        ? getAuth(inject(FIREBASE_APP))
        : null,
  },
  {
    provide: FIRESTORE,
    useFactory: () => getFirestore(inject(FIREBASE_APP)),
  },
];
