import { Injectable, inject } from '@angular/core';
import { doc, getDoc } from 'firebase/firestore';
import { Treasurer } from '../models/treasurer.model';
import { FIRESTORE } from '../core/firebase/firebase.providers';

@Injectable({ providedIn: 'root' })
export class TreasurersService {
  private readonly firestore = inject(FIRESTORE);

  async getTreasurer(uid: string): Promise<Treasurer | null> {
    const snapshot = await getDoc(doc(this.firestore, 'treasurers', uid));
    if (!snapshot.exists()) {
      return null;
    }

    return {
      uid: snapshot.id,
      isActive: snapshot.data()['isActive'] === true,
    };
  }
}
