import { FirebaseOptions } from 'firebase/app';

export const environment: { production: boolean; firebase: FirebaseOptions } = {
  production: false,
  firebase: {
    apiKey: 'AIzaSyBZqkI0ihhI_kAmoUEtBp_N4xoeTkk83vs',
    authDomain: 'flat-ledger-dev.firebaseapp.com',
    projectId: 'flat-ledger-dev',
    storageBucket: 'flat-ledger-dev.firebasestorage.app',
    messagingSenderId: '401741862394',
    appId: '1:401741862394:web:a7d61c315e2af65b748043',
    measurementId: 'G-3CTTCZ976F',
  },
};
