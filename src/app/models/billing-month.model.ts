import { Timestamp } from 'firebase/firestore';

export type BillingMonthStatus = 'open' | 'closed';

export interface BillingMonth {
  id?: string;
  monthKey: string;
  label: string;
  defaultAmount: number;
  status: BillingMonthStatus;
  createdAt: Timestamp;
  isPublic: boolean;
}
