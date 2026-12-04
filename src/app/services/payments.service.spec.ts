import { Payment } from '../models/payment.model';
import { isPaymentRecorded } from './payments.service';

describe('isPaymentRecorded', () => {
  const payment: Payment = {
    monthKey: '2026-12',
    flatNumber: 'G-3',
    amount: 900,
  };

  it('treats a new payment without a legacy status as recorded', () => {
    expect(isPaymentRecorded(payment)).toBe(true);
  });

  it('counts only approved legacy payments as recorded', () => {
    expect(isPaymentRecorded({ ...payment, status: 'Approved' })).toBe(true);
    expect(isPaymentRecorded({ ...payment, status: 'Submitted' })).toBe(false);
    expect(isPaymentRecorded({ ...payment, status: 'Rejected' })).toBe(false);
  });
});
