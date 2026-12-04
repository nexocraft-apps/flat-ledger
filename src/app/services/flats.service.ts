import { Injectable, inject } from '@angular/core';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Flat } from '../models/flat.model';
import { FIRESTORE } from '../core/firebase/firebase.providers';

@Injectable({ providedIn: 'root' })
export class FlatsService {
  private readonly firestore = inject(FIRESTORE);

  async listFlats(): Promise<Flat[]> {
    const flatsQuery = query(collection(this.firestore, 'flats'), where('isPublic', '==', true));
    const snapshot = await getDocs(flatsQuery);
    return snapshot.docs.map(
      (flatDocument) => ({ ...flatDocument.data(), id: flatDocument.id }) as Flat,
    );
  }
}
