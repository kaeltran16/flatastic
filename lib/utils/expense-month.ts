import { format, parse, parseISO } from 'date-fns';
import { ExpenseWithDetails } from '@/lib/supabase/types';

export interface MonthOption {
  value: string;
  label: string;
}

const MONTH_KEY_FORMAT = 'yyyy-MM';
const MONTH_LABEL_FORMAT = 'MMMM yyyy';

// parseISO reads a date-only string as local midnight, so it never shifts a month like new Date('yyyy-MM-dd') (utc) would
export function getMonthKey(date: string): string {
  return format(parseISO(date), MONTH_KEY_FORMAT);
}

export function currentMonthKey(now: Date = new Date()): string {
  return format(now, MONTH_KEY_FORMAT);
}

export function formatMonthLabel(monthKey: string): string {
  return format(parse(monthKey, MONTH_KEY_FORMAT, new Date()), MONTH_LABEL_FORMAT);
}

export function listExpenseMonths(expenses: Pick<ExpenseWithDetails, 'date'>[]): MonthOption[] {
  const keys = new Set(expenses.map((e) => getMonthKey(e.date)));
  // yyyy-MM sorts chronologically as a string
  return [...keys]
    .sort()
    .reverse()
    .map((value) => ({ value, label: formatMonthLabel(value) }));
}

export function isExpenseInMonth(expense: Pick<ExpenseWithDetails, 'date'>, monthKey: string): boolean {
  return getMonthKey(expense.date) === monthKey;
}

const sumUnsettled = (expense: Pick<ExpenseWithDetails, 'splits'>, userId: string) =>
  expense.splits
    .filter((s) => s.user_id === userId && !s.is_settled)
    .reduce((sum, s) => sum + s.amount_owed, 0);

// >0: person owes me, <0: I owe person. Only expenses paid by one of the two count.
export function netUnpaidForPersonInMonth(
  expenses: Pick<ExpenseWithDetails, 'date' | 'paid_by' | 'splits'>[],
  currentUserId: string,
  personId: string,
  monthKey: string
): number {
  let net = 0;
  for (const expense of expenses) {
    if (!isExpenseInMonth(expense, monthKey)) continue;
    if (expense.paid_by === currentUserId) net += sumUnsettled(expense, personId);
    else if (expense.paid_by === personId) net -= sumUnsettled(expense, currentUserId);
  }
  // + 0 turns a rounded -0 into 0 so callers can compare against zero
  return Math.round(net * 100) / 100 + 0;
}
