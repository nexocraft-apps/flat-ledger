import { Injectable, inject } from '@angular/core';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { BillingMonth } from '../models/billing-month.model';
import { FIRESTORE } from '../core/firebase/firebase.providers';

@Injectable({ providedIn: 'root' })
export class BillingMonthsService {
  private readonly firestore = inject(FIRESTORE);

  async listBillingMonths(): Promise<BillingMonth[]> {
    const monthsQuery = query(
      collection(this.firestore, 'billingMonths'),
      where('isPublic', '==', true),
    );
    const snapshot = await getDocs(monthsQuery);
    return snapshot.docs
      .map((monthDocument) => ({ ...monthDocument.data(), id: monthDocument.id }) as BillingMonth)
      .sort((left, right) => right.monthKey.localeCompare(left.monthKey));
  }
}
