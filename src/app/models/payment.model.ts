import { Timestamp } from 'firebase/firestore';

export type LegacyPaymentStatus = 'Submitted' | 'Approved' | 'Rejected';

export interface Payment {
  id?: string;
  monthKey: string;
  flatId?: string;
  flatNumber: string;
  amount: number;
  // Retained for reading older records; new payments no longer store this field.
  transactionDate?: string;
  isPublic?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  status?: LegacyPaymentStatus;
}
