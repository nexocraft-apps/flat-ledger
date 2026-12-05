import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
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
  private readonly authService = inject(AuthService);
  private readonly billingMonthsService = inject(BillingMonthsService);
  private readonly flatsService = inject(FlatsService);
  private readonly paymentsService = inject(PaymentsService);
  private readonly route = inject(ActivatedRoute);
  private paymentLoadSequence = 0;

  readonly months = signal<BillingMonth[]>([]);
  readonly flats = signal<Flat[]>([]);
  readonly payments = signal<Payment[]>([]);
  readonly authState = toSignal(this.authService.state$, {
    initialValue: this.authService.snapshot,
  });
  readonly selectedMonthKey = signal('');
  readonly searchTerm = signal('');
  readonly loading = signal(true);
  readonly paymentsLoading = signal(false);
  readonly ledgerReady = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');
  readonly savingFlatId = signal('');
  readonly signingOut = signal(false);
  readonly exportingPdf = signal(false);
  readonly isActiveTreasurer = computed(() => !!this.authState().treasurer?.isActive);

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
      [row.flat.flatNumber, row.status]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(search)),
    );
  });
  readonly totalCollected = computed(() =>
    this.rows()
      .filter((row) => row.payment)
      .reduce((total, row) => total + row.amount, 0),
  );
  readonly totalExpected = computed(() =>
    this.rows().reduce((total, row) => total + row.dueAmount, 0),
  );
  readonly collectionProgress = computed(() => {
    const expected = this.totalExpected();
    return expected > 0 ? Math.min(100, Math.round((this.totalCollected() / expected) * 100)) : 0;
  });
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
    this.successMessage.set('');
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

  async markPaid(row: LedgerRow): Promise<void> {
    this.errorMessage.set('');
    this.successMessage.set('');

    const month = this.selectedMonth();
    const treasurer = this.authState().treasurer;
    if (
      !treasurer?.isActive ||
      !this.authState().firebaseUser ||
      !month ||
      month.status !== 'open' ||
      !row.flat.id ||
      row.payment
    ) {
      this.errorMessage.set(
        'An active treasurer, an open month, and an unpaid active flat are required.',
      );
      return;
    }

    this.savingFlatId.set(row.flat.id);
    try {
      const entry = {
        monthKey: month.monthKey,
        flatId: row.flat.id,
        flatNumber: row.flat.flatNumber,
        amount: month.defaultAmount,
      };
      const paymentId = await this.paymentsService.recordPayment(entry, treasurer.uid);
      this.payments.update((payments) => [
        ...payments,
        { ...entry, id: paymentId, isPublic: true },
      ]);
      this.successMessage.set(`Payment recorded for ${row.flat.flatNumber}.`);
    } catch (error) {
      this.errorMessage.set(errorMessage(error));
    } finally {
      this.savingFlatId.set('');
    }
  }

  async markUnpaid(row: LedgerRow): Promise<void> {
    this.errorMessage.set('');
    this.successMessage.set('');

    const payment = row.payment;
    const treasurer = this.authState().treasurer;
    if (!treasurer?.isActive || !this.authState().firebaseUser || !payment?.id) {
      this.errorMessage.set('An active treasurer and a recorded payment are required.');
      return;
    }

    const month = this.selectedMonth();
    if (!month || payment.monthKey !== month.monthKey) {
      this.errorMessage.set('Select the month containing this payment and try again.');
      return;
    }

    const confirmed = window.confirm(
      `Permanently remove the payment for ${row.flat.flatNumber} in ${month.label}?`,
    );
    if (!confirmed) {
      return;
    }

    this.savingFlatId.set(row.flat.id ?? payment.id);
    try {
      await this.paymentsService.removePayment(payment, treasurer.uid);
      this.payments.update((payments) => payments.filter((item) => item.id !== payment.id));
      this.successMessage.set(
        `Payment removed for ${row.flat.flatNumber}. It is now marked unpaid.`,
      );
    } catch (error) {
      this.errorMessage.set(errorMessage(error));
    } finally {
      this.savingFlatId.set('');
    }
  }

  async signOut(): Promise<void> {
    this.errorMessage.set('');
    this.successMessage.set('');
    this.signingOut.set(true);
    try {
      await this.authService.signOut();
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'Could not sign out. Please try again.',
      );
    } finally {
      this.signingOut.set(false);
    }
  }

  async exportPdf(): Promise<void> {
    this.errorMessage.set('');
    this.successMessage.set('');

    const auth = this.authState();
    const month = this.selectedMonth();
    if (!auth.firebaseUser || !auth.treasurer?.isActive || !month || !this.ledgerReady()) {
      this.errorMessage.set(
        'An active treasurer and a loaded monthly ledger are required to export.',
      );
      return;
    }

    this.exportingPdf.set(true);
    try {
      const [{ jsPDF }, { autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const reportRows = this.rows();
      const document = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const tableHeadColor: [number, number, number] = [35, 123, 92];
      const alternateRowColor: [number, number, number] = [246, 248, 249];
      document.setProperties({ title: `FlatLedger - ${month.label} collection report` });
      document.setFont('helvetica', 'bold');
      document.setFontSize(17);
      document.text('FlatLedger - Monthly maintenance report', 14, 18);

      document.setFont('helvetica', 'normal');
      document.setFontSize(10);
      document.text(`Billing month: ${month.label}`, 14, 27);
      document.text(
        `Collected: INR ${formatPdfAmount(this.totalCollected())} of INR ${formatPdfAmount(this.totalExpected())} expected (${this.collectionProgress()}%)`,
        14,
        34,
      );
      document.text(
        `Outstanding: INR ${formatPdfAmount(this.yetToPayTotal())} | Flats: ${this.paidCount()} paid, ${this.yetToPayCount()} unpaid`,
        14,
        41,
      );

      const tableBody = reportRows.map((row) => [
        row.flat.flatNumber,
        row.status,
        `INR ${formatPdfAmount(row.payment ? row.amount : 0)}`,
      ]);
      const tableHead = [['Flat', 'Status', 'Amount paid']];
      const tableOptions = (body: string[][], leftColumn: boolean) => ({
        startY: 47,
        head: tableHead,
        body,
        tableWidth: 90,
        margin: leftColumn ? { left: 12, right: 108 } : { left: 108, right: 12 },
        styles: {
          font: 'helvetica',
          fontSize: 8,
          cellPadding: 1.2,
          minCellHeight: 5.2,
          halign: 'center' as const,
        },
        headStyles: { fillColor: tableHeadColor, textColor: 255, halign: 'center' as const },
        alternateRowStyles: { fillColor: alternateRowColor },
        columnStyles: {
          0: { cellWidth: 22, halign: 'center' as const },
          1: { cellWidth: 28, halign: 'center' as const },
          2: { cellWidth: 40, halign: 'center' as const },
        },
      });

      if (reportRows.length > 0 && reportRows.length <= 80) {
        const splitIndex = Math.ceil(reportRows.length / 2);
        autoTable(document, tableOptions(tableBody.slice(0, splitIndex), true));
        autoTable(document, tableOptions(tableBody.slice(splitIndex), false));
      } else {
        autoTable(document, {
          startY: 47,
          head: tableHead,
          body: tableBody.length ? tableBody : [['—', 'No active flats', '—']],
          margin: { left: 14, right: 14 },
          styles: {
            font: 'helvetica',
            fontSize: 9,
            cellPadding: 2,
            halign: 'center',
          },
          headStyles: { fillColor: [35, 123, 92], textColor: 255, halign: 'center' },
          alternateRowStyles: { fillColor: [246, 248, 249] },
        });
      }

      document.save(`flat-ledger-${month.monthKey}.pdf`);
      this.successMessage.set('Monthly report downloaded as a PDF.');
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error
          ? `Could not generate the PDF: ${error.message}`
          : 'Could not generate the PDF.',
      );
    } finally {
      this.exportingPdf.set(false);
    }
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

function formatPdfAmount(amount: number): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount);
}
