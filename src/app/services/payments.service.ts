import { Injectable, inject } from '@angular/core';
import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { Flat } from '../models/flat.model';
import { Payment } from '../models/payment.model';
import { FIRESTORE } from '../core/firebase/firebase.providers';

export interface PaymentEntry {
  monthKey: string;
  flatId: string;
  flatNumber: string;
  amount: number;
  transactionDate: string;
}

@Injectable({ providedIn: 'root' })
export class PaymentsService {
  private readonly firestore = inject(FIRESTORE);

  async listPaymentsByMonth(monthKey: string): Promise<Payment[]> {
    const paymentsQuery = query(
      collection(this.firestore, 'payments'),
      where('monthKey', '==', monthKey),
      where('isPublic', '==', true),
    );
    const snapshot = await getDocs(paymentsQuery);
    return snapshot.docs.map(
      (paymentDocument) => ({ ...paymentDocument.data(), id: paymentDocument.id }) as Payment,
    );
  }

  async recordPayment(entry: PaymentEntry, treasurerUid: string): Promise<string> {
    if (!treasurerUid.trim()) {
      throw new Error('A recording treasurer uid is required.');
    }
    validatePaymentEntry(entry);

    const paymentRef = doc(
      this.firestore,
      'payments',
      paymentDocumentId(entry.monthKey, entry.flatId),
    );
    const monthRef = doc(this.firestore, 'billingMonths', entry.monthKey);
    const flatRef = doc(this.firestore, 'flats', entry.flatId);
    const treasurerRef = doc(this.firestore, 'treasurers', treasurerUid);

    await runTransaction(this.firestore, async (transaction) => {
      const [monthSnapshot, flatSnapshot, treasurerSnapshot, paymentSnapshot] = await Promise.all([
        transaction.get(monthRef),
        transaction.get(flatRef),
        transaction.get(treasurerRef),
        transaction.get(paymentRef),
      ]);

      if (!treasurerSnapshot.exists() || treasurerSnapshot.data()['isActive'] !== true) {
        throw new Error('An active treasurer is required to record a payment.');
      }
      if (!monthSnapshot.exists() || monthSnapshot.data()['status'] !== 'open') {
        throw new Error('The selected billing month is not open for payments.');
      }
      if (
        !flatSnapshot.exists() ||
        flatSnapshot.data()['isActive'] !== true ||
        flatSnapshot.data()['flatNumber'] !== entry.flatNumber
      ) {
        throw new Error('The selected flat is not active or no longer matches the ledger.');
      }
      if (paymentSnapshot.exists()) {
        const legacyStatus = paymentSnapshot.data()['status'];
        if (legacyStatus !== 'Submitted' && legacyStatus !== 'Rejected') {
          throw new Error('A payment is already recorded for this flat and month.');
        }
      }

      transaction.set(paymentRef, {
        ...entry,
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return paymentRef.id;
  }
}

export function isPaymentRecorded(payment: Payment | null | undefined): boolean {
  return !!payment && (payment.status === undefined || payment.status === 'Approved');
}

export function paymentMatchesFlat(payment: Payment, flat: Flat): boolean {
  if (payment.flatId && flat.id) {
    return payment.flatId === flat.id;
  }
  return payment.flatNumber === flat.flatNumber;
}

function validatePaymentEntry(entry: PaymentEntry): void {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.monthKey)) {
    throw new Error('Select a valid billing month.');
  }
  if (!entry.flatId.trim() || !entry.flatNumber.trim()) {
    throw new Error('Select a valid flat.');
  }
  if (!Number.isFinite(entry.amount) || entry.amount <= 0) {
    throw new Error('Enter an amount greater than zero.');
  }
  if (!isValidTransactionDate(entry.transactionDate)) {
    throw new Error('Enter a valid transaction date.');
  }
}

function isValidTransactionDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function paymentDocumentId(monthKey: string, flatId: string): string {
  return `${monthKey}_${flatId}`;
}
