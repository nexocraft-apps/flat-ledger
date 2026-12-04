import { Timestamp } from 'firebase/firestore';

export type LegacyPaymentStatus = 'Submitted' | 'Approved' | 'Rejected';

export interface Payment {
  id?: string;
  monthKey: string;
  flatId?: string;
  flatNumber: string;
  amount: number;
  transactionDate?: string;
  isPublic?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  status?: LegacyPaymentStatus;
}
