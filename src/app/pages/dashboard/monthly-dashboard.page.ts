import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BillingMonth } from '../../models/billing-month.model';
import { compareFlatNumbers, Flat } from '../../models/flat.model';
import { Payment } from '../../models/payment.model';
import { BillingMonthsService } from '../../services/billing-months.service';
import { FlatsService } from '../../services/flats.service';
import {
  isPaymentRecorded,
  paymentMatchesFlat,
  PaymentsService,
} from '../../services/payments.service';

type LedgerStatus = 'Paid' | 'Yet to pay';

interface LedgerRow {
  flat: Flat;
  payment: Payment | null;
  status: LedgerStatus;
  amount: number;
  dueAmount: number;
}

@Component({
  imports: [CurrencyPipe, RouterLink],
  selector: 'app-monthly-dashboard-page',
  styleUrl: './monthly-dashboard.page.css',
  templateUrl: './monthly-dashboard.page.html',
})
export class MonthlyDashboardPage implements OnInit {
  private readonly billingMonthsService = inject(BillingMonthsService);
  private readonly flatsService = inject(FlatsService);
  private readonly paymentsService = inject(PaymentsService);
  private readonly route = inject(ActivatedRoute);
  private paymentLoadSequence = 0;

  readonly months = signal<BillingMonth[]>([]);
  readonly flats = signal<Flat[]>([]);
  readonly payments = signal<Payment[]>([]);
  readonly selectedMonthKey = signal('');
  readonly searchTerm = signal('');
  readonly loading = signal(true);
  readonly paymentsLoading = signal(false);
  readonly ledgerReady = signal(false);
  readonly errorMessage = signal('');

  readonly selectedMonth = computed(
    () => this.months().find((month) => month.monthKey === this.selectedMonthKey()) ?? null,
  );
  readonly rows = computed(() => {
    if (!this.selectedMonthKey() || !this.ledgerReady()) {
      return [];
    }

    const activeFlats = this.flats()
      .filter((flat) => flat.isActive)
      .sort((left, right) => compareFlatNumbers(left.flatNumber, right.flatNumber));
    const monthPayments = this.payments();

    return activeFlats.map((flat): LedgerRow => {
      const foundPayment =
        monthPayments.find((candidate) => paymentMatchesFlat(candidate, flat)) ?? null;
      const payment = isPaymentRecorded(foundPayment) ? foundPayment : null;
      const dueAmount = this.selectedMonth()?.defaultAmount ?? 0;

      return {
        flat,
        payment,
        status: payment ? 'Paid' : 'Yet to pay',
        amount: payment?.amount ?? dueAmount,
        dueAmount,
      };
    });
  });
  readonly visibleRows = computed(() => {
    const search = this.searchTerm().trim().toLowerCase();
    if (!search) {
      return this.rows();
    }

    return this.rows().filter((row) =>
      [row.flat.flatNumber, row.status, row.payment?.transactionDate]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(search)),
    );
  });
  readonly totalCollected = computed(() =>
    this.rows()
      .filter((row) => row.payment)
      .reduce((total, row) => total + row.amount, 0),
  );
  readonly paidCount = computed(() => this.rows().filter((row) => row.payment).length);
  readonly yetToPayTotal = computed(() =>
    this.rows()
      .filter((row) => !row.payment)
      .reduce((total, row) => total + row.dueAmount, 0),
  );
  readonly yetToPayCount = computed(() => this.rows().filter((row) => !row.payment).length);

  ngOnInit(): void {
    void this.loadDashboard();
  }

  async loadDashboard(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    this.ledgerReady.set(false);
    this.months.set([]);
    this.flats.set([]);
    this.payments.set([]);
    this.selectedMonthKey.set('');

    try {
      const [months, flats] = await Promise.all([
        this.billingMonthsService.listBillingMonths(),
        this.flatsService.listFlats(),
      ]);
      this.months.set(months);
      this.flats.set(flats);

      const currentMonthKey = getCurrentMonthKey();
      const requestedMonthKey = this.route.snapshot.queryParamMap.get('monthKey');
      const initialMonthKey =
        requestedMonthKey && months.some((month) => month.monthKey === requestedMonthKey)
          ? requestedMonthKey
          : months.some((month) => month.monthKey === currentMonthKey)
            ? currentMonthKey
            : (months[0]?.monthKey ?? '');
      this.selectedMonthKey.set(initialMonthKey);
      await this.loadPayments(initialMonthKey);
    } catch (error) {
      this.errorMessage.set(errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  onMonthChange(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }
    const monthKey = event.target.value;
    this.selectedMonthKey.set(monthKey);
    this.payments.set([]);
    void this.loadPayments(monthKey);
  }

  onSearchChange(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.searchTerm.set(event.target.value);
    }
  }

  statusClass(status: LedgerStatus): string {
    return status.toLowerCase().replaceAll(' ', '-');
  }

  private async loadPayments(monthKey: string): Promise<void> {
    const sequence = ++this.paymentLoadSequence;
    if (!monthKey) {
      this.payments.set([]);
      this.paymentsLoading.set(false);
      this.ledgerReady.set(true);
      return;
    }

    this.paymentsLoading.set(true);
    this.ledgerReady.set(false);
    this.errorMessage.set('');
    try {
      const payments = await this.paymentsService.listPaymentsByMonth(monthKey);
      if (sequence === this.paymentLoadSequence) {
        this.payments.set(payments);
        this.ledgerReady.set(true);
      }
    } catch (error) {
      if (sequence === this.paymentLoadSequence) {
        this.errorMessage.set(errorMessage(error));
        this.ledgerReady.set(false);
      }
    } finally {
      if (sequence === this.paymentLoadSequence) {
        this.paymentsLoading.set(false);
      }
    }
  }
}

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong while loading the ledger.';
}
