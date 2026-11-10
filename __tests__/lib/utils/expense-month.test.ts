import {
  currentMonthKey,
  formatMonthLabel,
  getMonthKey,
  isExpenseInMonth,
  listExpenseMonths,
  netUnpaidForPersonInMonth,
} from '@/lib/utils/expense-month';
import { ExpenseWithDetails } from '@/lib/supabase/types';

type NetInput = Pick<ExpenseWithDetails, 'date' | 'paid_by' | 'splits'>;

const ME = 'u1';
const P = 'u2';
const MONTH = '2026-03';

const split = (user_id: string, amount_owed: number, is_settled: boolean | null = false) =>
  ({ user_id, amount_owed, is_settled }) as ExpenseWithDetails['splits'][number];

const expense = (
  paid_by: string,
  splits: ExpenseWithDetails['splits'],
  date = '2026-03-10'
): NetInput => ({ date, paid_by, splits });

const net = (expenses: NetInput[]) => netUnpaidForPersonInMonth(expenses, ME, P, MONTH);

describe('getMonthKey', () => {
  it('reads date-only strings in the local calendar month', () => {
    expect(getMonthKey('2026-03-01')).toBe('2026-03');
    expect(getMonthKey('2026-03-31')).toBe('2026-03');
  });

  it('reads full instants in the local calendar month', () => {
    expect(getMonthKey(new Date(2026, 2, 1, 0, 30).toISOString())).toBe('2026-03');
    expect(getMonthKey(new Date(2026, 1, 28, 23, 30).toISOString())).toBe('2026-02');
  });
});

describe('currentMonthKey', () => {
  it('formats the given date', () => {
    expect(currentMonthKey(new Date(2026, 10, 10))).toBe('2026-11');
  });
});

describe('formatMonthLabel', () => {
  it('renders month name and year', () => {
    expect(formatMonthLabel('2026-03')).toBe('March 2026');
  });
});

describe('listExpenseMonths', () => {
  it('returns distinct months newest first', () => {
    const result = listExpenseMonths([
      { date: '2026-01-05' },
      { date: '2026-03-02' },
      { date: '2026-01-20' },
      { date: '2025-12-31' },
    ]);
    expect(result.map((m) => m.value)).toEqual(['2026-03', '2026-01', '2025-12']);
    expect(result.map((m) => m.label)).toEqual(['March 2026', 'January 2026', 'December 2025']);
  });

  it('returns empty for no expenses', () => {
    expect(listExpenseMonths([])).toEqual([]);
  });
});

describe('isExpenseInMonth', () => {
  it('matches by month of date', () => {
    expect(isExpenseInMonth({ date: '2026-03-31' }, '2026-03')).toBe(true);
    expect(isExpenseInMonth({ date: '2026-04-01' }, '2026-03')).toBe(false);
  });
});

describe('netUnpaidForPersonInMonth', () => {
  it('is positive when person owes me', () => {
    expect(net([expense(ME, [split(P, 40)])])).toBe(40);
  });

  it('is negative when I owe person', () => {
    expect(net([expense(P, [split(ME, 25)])])).toBe(-25);
  });

  it('nets both directions', () => {
    expect(net([expense(ME, [split(P, 40)]), expense(P, [split(ME, 25)])])).toBe(15);
  });

  it('is zero when both directions cancel', () => {
    expect(net([expense(ME, [split(P, 30)]), expense(P, [split(ME, 30)])])).toBe(0);
  });

  it('excludes settled splits and counts null as unsettled', () => {
    expect(net([expense(ME, [split(P, 40, true)])])).toBe(0);
    expect(net([expense(ME, [split(P, 40, null)])])).toBe(40);
  });

  it('excludes expenses outside the month', () => {
    expect(net([expense(ME, [split(P, 40)], '2026-04-01')])).toBe(0);
    expect(net([expense(ME, [split(P, 40)], '2026-02-28')])).toBe(0);
  });

  it('excludes expenses paid by a third member', () => {
    expect(net([expense('u3', [split(ME, 10), split(P, 10)])])).toBe(0);
  });

  it('ignores the payer own split', () => {
    expect(net([expense(ME, [split(ME, 50), split(P, 50)])])).toBe(50);
  });

  it('rounds cent residue to exactly zero', () => {
    const result = net([expense(ME, [split(P, 0.1)]), expense(ME, [split(P, 0.2)]), expense(P, [split(ME, 0.3)])]);
    expect(result).toBe(0);
  });
});
