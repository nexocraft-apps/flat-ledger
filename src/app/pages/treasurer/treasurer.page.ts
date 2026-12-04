import { CommonModule, CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { BillingMonth } from '../../models/billing-month.model';
import { compareFlatNumbers, Flat } from '../../models/flat.model';
import { Payment } from '../../models/payment.model';
import { BillingMonthsService } from '../../services/billing-months.service';
import { FlatsService } from '../../services/flats.service';
import {
  isPaymentRecorded,
  paymentMatchesFlat,
  PaymentEntry,
  PaymentsService,
} from '../../services/payments.service';

@Component({
  imports: [CommonModule, CurrencyPipe, ReactiveFormsModule, RouterLink],
  selector: 'app-treasurer-page',
  styleUrl: './treasurer.page.css',
  templateUrl: './treasurer.page.html',
})
export class TreasurerPage implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly billingMonthsService = inject(BillingMonthsService);
  private readonly flatsService = inject(FlatsService);
  private readonly paymentsService = inject(PaymentsService);
  private readonly router = inject(Router);
  private paymentLoadSequence = 0;

  readonly authState = toSignal(this.authService.state$, {
    initialValue: this.authService.snapshot,
  });
  readonly months = signal<BillingMonth[]>([]);
  readonly flats = signal<Flat[]>([]);
  readonly payments = signal<Payment[]>([]);
  readonly selectedMonthKey = signal('');
  readonly selectedFlatId = signal('');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly signingOut = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly selectedMonth = computed(
    () => this.months().find((month) => month.monthKey === this.selectedMonthKey()) ?? null,
  );
  readonly openMonths = computed(() => this.months().filter((month) => month.status === 'open'));
  readonly activeFlats = computed(() =>
    this.flats()
      .filter((flat) => flat.isActive && !!flat.id)
      .sort((left, right) => compareFlatNumbers(left.flatNumber, right.flatNumber)),
  );
  readonly eligibleFlats = computed(() =>
    this.activeFlats().filter(
      (flat) =>
        !this.payments().some(
          (payment) => paymentMatchesFlat(payment, flat) && isPaymentRecorded(payment),
        ),
    ),
  );
  readonly selectedFlat = computed(
    () => this.activeFlats().find((flat) => flat.id === this.selectedFlatId()) ?? null,
  );
  readonly expectedAmount = computed(() => this.selectedMonth()?.defaultAmount ?? 0);
  readonly form = new FormGroup({
    amount: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01)]),
    transactionDate: new FormControl(todayIsoDate(), {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\d{4}-\d{2}-\d{2}$/)],
    }),
  });

  ngOnInit(): void {
    void this.loadPage();
  }

  onMonthChange(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }

    const monthKey = event.target.value;
    this.selectedMonthKey.set(monthKey);
    this.selectedFlatId.set('');
    this.payments.set([]);
    this.errorMessage.set('');
    this.successMessage.set('');
    this.form.reset({ amount: null, transactionDate: todayIsoDate() });
    void this.loadPayments(monthKey);
  }

  onFlatChange(event: Event): void {
    const select = event.target;
    if (!(select instanceof HTMLSelectElement)) {
      return;
    }

    const flat = this.eligibleFlats().find((candidate) => candidate.id === select.value);
    this.selectedFlatId.set(flat?.id ?? '');
    this.successMessage.set('');
    this.form.patchValue({
      amount: flat ? (this.selectedMonth()?.defaultAmount ?? null) : null,
      transactionDate: todayIsoDate(),
    });
  }

  async recordPayment(): Promise<void> {
    this.errorMessage.set('');
    this.successMessage.set('');
    this.form.markAllAsTouched();

    const month = this.selectedMonth();
    const flat = this.selectedFlat();
    const treasurer = this.authState().treasurer;
    const values = this.form.getRawValue();
    if (
      this.form.invalid ||
      !month ||
      month.status !== 'open' ||
      !flat?.id ||
      !treasurer?.isActive
    ) {
      this.errorMessage.set(
        'Select an open month and an unpaid active flat, then enter the payment details.',
      );
      return;
    }

    const entry: PaymentEntry = {
      monthKey: month.monthKey,
      flatId: flat.id,
      flatNumber: flat.flatNumber,
      amount: values.amount ?? 0,
      transactionDate: values.transactionDate,
    };

    this.saving.set(true);
    try {
      const paymentId = await this.paymentsService.recordPayment(entry, treasurer.uid);
      this.payments.update((payments) => [
        ...payments,
        { ...entry, id: paymentId, isPublic: true },
      ]);
      this.selectedFlatId.set('');
      this.form.reset({
        amount: null,
        transactionDate: todayIsoDate(),
      });
      this.successMessage.set(`Payment recorded successfully for ${flat.flatNumber}.`);
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'Could not record the payment.',
      );
    } finally {
      this.saving.set(false);
    }
  }

  async signOut(): Promise<void> {
    this.signingOut.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.signOut();
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'Could not sign out. Please try again.',
      );
    } finally {
      this.signingOut.set(false);
    }
  }

  private async loadPage(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const state = this.authState();
      if (!state.firebaseUser || !state.treasurer?.isActive) {
        throw new Error('An active treasurer account is required to record payments.');
      }

      const [months, flats] = await Promise.all([
        this.billingMonthsService.listBillingMonths(),
        this.flatsService.listFlats(),
      ]);
      this.months.set(months);
      this.flats.set(flats);

      const openMonths = this.openMonths();
      const currentMonthKey = getCurrentMonthKey();
      const initialMonth =
        openMonths.find((month) => month.monthKey === currentMonthKey) ?? openMonths[0] ?? null;
      this.selectedMonthKey.set(initialMonth?.monthKey ?? '');
      if (initialMonth) {
        await this.loadPayments(initialMonth.monthKey);
      } else {
        this.payments.set([]);
        this.errorMessage.set(
          'No open billing month is configured. Update billingMonths in Firebase Console.',
        );
      }
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'Could not load the treasurer page.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  private async loadPayments(monthKey: string): Promise<void> {
    const sequence = ++this.paymentLoadSequence;
    if (!monthKey) {
      this.payments.set([]);
      return;
    }

    try {
      const payments = await this.paymentsService.listPaymentsByMonth(monthKey);
      if (sequence === this.paymentLoadSequence) {
        this.payments.set(payments);
      }
    } catch (error) {
      if (sequence === this.paymentLoadSequence) {
        this.errorMessage.set(
          error instanceof Error ? error.message : 'Could not load this month’s ledger.',
        );
      }
    }
  }
}

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function todayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
