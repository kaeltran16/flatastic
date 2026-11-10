import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { format, parse, subMonths } from 'date-fns';
import ExpensesPage from '@/app/expenses/page';
import { useExpenses } from '@/hooks/use-expense';
import { useBalances } from '@/hooks/use-balance';
import { useHouseholdMembers } from '@/hooks/use-household-member';
import { currentMonthKey, formatMonthLabel } from '@/lib/utils/expense-month';
import { Profile } from '@/lib/supabase/schema.alias';
import { Balance, ExpenseWithDetails } from '@/lib/supabase/types';

jest.mock('@/hooks/use-expense', () => ({ useExpenses: jest.fn() }));
jest.mock('@/hooks/use-balance', () => ({ useBalances: jest.fn() }));
jest.mock('@/hooks/use-household-member', () => ({
  useHouseholdMembers: jest.fn(),
}));

const mockUseExpenses = useExpenses as jest.Mock;
const mockUseBalances = useBalances as jest.Mock;
const mockUseHouseholdMembers = useHouseholdMembers as jest.Mock;

const CUR = currentMonthKey();
const PREV = format(subMonths(parse(CUR, 'yyyy-MM', new Date()), 1), 'yyyy-MM');
const CUR_LABEL = formatMonthLabel(CUR);
const PREV_LABEL = formatMonthLabel(PREV);

const profile = (id: string, name: string): Profile => ({
  id,
  full_name: name,
  email: `${id}@example.com`,
  household_id: 'h1',
  avatar_url: null,
  created_at: null,
  is_available: true,
  payment_link: null,
  timezone: null,
  updated_at: null,
});

const ME = profile('u1', 'Me');
const ALEX = profile('u2', 'Alex');
const SAM = profile('u3', 'Sam');
const MEMBERS = [ME, ALEX, SAM];

type SplitSpec = [userId: string, amount: number, settled?: boolean];

const expense = (
  id: string,
  description: string,
  category: string,
  payer: Profile,
  date: string,
  splits: SplitSpec[],
  createdAt = `${date}T09:00:00`
): ExpenseWithDetails => {
  const amount = splits.reduce((sum, [, owed]) => sum + owed, 0);
  const splitRows = splits.map(([userId, owed, settled]) => ({
    id: `${id}-${userId}`,
    expense_id: id,
    user_id: userId,
    amount_owed: owed,
    is_settled: settled ?? userId === payer.id,
    created_at: createdAt,
  }));
  return {
    id,
    description,
    category,
    amount,
    date,
    created_at: createdAt,
    updated_at: createdAt,
    household_id: 'h1',
    paid_by: payer.id,
    split_type: 'custom',
    payer,
    splits: splitRows,
    your_share: splitRows.find((s) => s.user_id === ME.id)?.amount_owed ?? 0,
    status: splitRows.every((s) => s.is_settled) ? 'settled' : 'pending',
  };
};

// prev month: alex owes me 20 + 15 = 35 (p4 my split is settled); i owe sam 30 - 20 = 10
const P1 = expense('p1', 'Prev groceries', 'groceries', ME, `${PREV}-05`, [
  ['u1', 20],
  ['u2', 20],
  ['u3', 20],
]);
const P2 = expense('p2', 'Prev dinner', 'food', ME, `${PREV}-08`, [
  ['u1', 15],
  ['u2', 15],
]);
const P3 = expense('p3', 'Prev utilities', 'utilities', SAM, `${PREV}-12`, [
  ['u1', 30],
  ['u3', 30],
]);
// dated last month but entered this month: must not count toward this month's stats
const P4 = expense(
  'p4',
  'Prev late bill',
  'household',
  ALEX,
  `${PREV}-20`,
  [
    ['u1', 25, true],
    ['u2', 25],
  ],
  `${CUR}-02T09:00:00`
);
const C1 = expense('c1', 'Current rent', 'household', ME, `${CUR}-03`, [
  ['u1', 50],
  ['u2', 50],
]);
const C2 = expense('c2', 'Current snacks', 'groceries', ALEX, `${CUR}-05`, [
  ['u1', 6],
  ['u2', 6],
]);

const ALL_EXPENSES = [C2, C1, P4, P3, P2, P1];
const PREV_DESCRIPTIONS = ['Prev groceries', 'Prev dinner', 'Prev utilities', 'Prev late bill'];
const CUR_DESCRIPTIONS = ['Current rent', 'Current snacks'];
const ALL_DESCRIPTIONS = [...PREV_DESCRIPTIONS, ...CUR_DESCRIPTIONS];

const BALANCES: Balance[] = [
  { fromUser: ALEX, toUser: ME, amount: 85, related_splits: [] },
  { fromUser: ME, toUser: SAM, amount: 10, related_splits: [] },
];

const mockExpenses = (expenses: ExpenseWithDetails[]) =>
  mockUseExpenses.mockReturnValue({
    expenses,
    currentUser: ME,
    loading: false,
    error: null,
    stats: {},
    addExpense: jest.fn(),
    editExpense: jest.fn(),
    deleteExpense: jest.fn(),
    settleExpense: jest.fn(),
    settlePayment: jest.fn(),
  });

beforeEach(() => {
  mockExpenses(ALL_EXPENSES);
  mockUseBalances.mockReturnValue({
    balances: BALANCES,
    yourBalances: BALANCES,
    yourNetBalance: 75,
    loading: false,
    error: null,
  });
  mockUseHouseholdMembers.mockReturnValue({ members: MEMBERS });
});

const listed = () =>
  ALL_DESCRIPTIONS.filter((d) => screen.queryByRole('heading', { name: d }));

const monthSelect = () => screen.getByRole('combobox', { name: 'Month filter' });

const pickMonth = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  await user.click(monthSelect());
  await user.click(screen.getByRole('option', { name: label }));
};

const pickPerson = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  const card = screen.getByText('Outstanding Balances').closest('[class*="overflow-hidden"]');
  await user.click(within(card as HTMLElement).getByText(name));
};

const summaryCount = () =>
  screen.queryByText(
    (_, el) => el?.tagName === 'SPAN' && /^\d+ of \d+ expenses$/.test(el.textContent ?? '')
  )?.textContent;

const statRow = (label: string) =>
  screen.getByText(label).closest('[class*="justify-between"]') as HTMLElement;

describe('ExpensesPage month filter', () => {
  it('picking a month narrows the list and shows the month badge', async () => {
    const user = userEvent.setup();
    render(<ExpensesPage />);

    await pickMonth(user, PREV_LABEL);

    expect(listed().sort()).toEqual([...PREV_DESCRIPTIONS].sort());
    expect(summaryCount()).toBe('4 of 6 expenses');
    const clear = screen.getByRole('button', { name: 'Clear month filter' });
    expect(clear.parentElement).toHaveTextContent(PREV_LABEL);
  });

  it('stat cards follow the picked month', async () => {
    const user = userEvent.setup();
    render(<ExpensesPage />);

    await pickMonth(user, PREV_LABEL);

    expect(within(statRow(`Total ${PREV_LABEL}`)).getByText('$200.00')).toBeInTheDocument();
    const share = statRow('Your Share');
    expect(within(share).getByText(`Your portion of ${PREV_LABEL}`)).toBeInTheDocument();
    expect(within(share).getByText('$90.00')).toBeInTheDocument();
    expect(screen.queryByText('Total This Month')).not.toBeInTheDocument();
  });

  it('on All time stat cards count only expenses dated this month', () => {
    render(<ExpensesPage />);

    expect(within(statRow('Total This Month')).getByText('$112.00')).toBeInTheDocument();
    expect(within(statRow('Your Share')).getByText('$56.00')).toBeInTheDocument();
    expect(screen.queryByText(`Total ${CUR_LABEL}`)).not.toBeInTheDocument();
  });

  it('shows what a picked person owes for the picked month', async () => {
    const user = userEvent.setup();
    render(<ExpensesPage />);

    await pickPerson(user, 'Alex');
    await pickMonth(user, PREV_LABEL);
    expect(screen.getByText(`Alex owes you $35.00 in ${PREV_LABEL}`)).toBeInTheDocument();

    await pickPerson(user, 'Sam');
    expect(screen.getByText(`You owe Sam $10.00 in ${PREV_LABEL}`)).toBeInTheDocument();
    expect(screen.queryByText(/owes you/)).not.toBeInTheDocument();
  });

  it('shows Settled up when unpaid amounts cancel, including cent residue', async () => {
    mockExpenses([
      expense('s1', 'Prev a', 'food', ME, `${PREV}-03`, [['u1', 0.1], ['u2', 0.1]]),
      expense('s2', 'Prev b', 'food', ME, `${PREV}-04`, [['u1', 0.2], ['u2', 0.2]]),
      expense('s3', 'Prev c', 'food', ALEX, `${PREV}-06`, [['u1', 0.3], ['u2', 0.3]]),
    ]);
    const user = userEvent.setup();
    render(<ExpensesPage />);

    await pickPerson(user, 'Alex');
    await pickMonth(user, PREV_LABEL);

    expect(screen.getByText(`Settled up for ${PREV_LABEL}`)).toBeInTheDocument();
    expect(screen.queryByText(/owes you|You owe Alex/)).not.toBeInTheDocument();
  });

  it('owed figure ignores the category filter', async () => {
    const user = userEvent.setup();
    render(<ExpensesPage />);

    await pickPerson(user, 'Alex');
    await pickMonth(user, PREV_LABEL);
    expect(listed().sort()).toEqual(['Prev dinner', 'Prev groceries', 'Prev late bill']);

    const category = screen
      .getAllByRole('combobox')
      .find((el) => el.textContent === 'All Categories') as HTMLElement;
    await user.click(category);
    await user.click(screen.getByRole('option', { name: 'Food & Dining' }));

    expect(listed()).toEqual(['Prev dinner']);
    expect(screen.getByText(`Alex owes you $35.00 in ${PREV_LABEL}`)).toBeInTheDocument();
  });

  it('Clear All resets the month to All time', async () => {
    const user = userEvent.setup();
    render(<ExpensesPage />);

    await pickMonth(user, PREV_LABEL);
    await user.click(screen.getByRole('button', { name: /^Clear All$/ }));

    expect(monthSelect()).toHaveTextContent('All time');
    expect(screen.queryByRole('button', { name: 'Clear month filter' })).not.toBeInTheDocument();
    expect(listed().sort()).toEqual([...ALL_DESCRIPTIONS].sort());
  });

  it('a person without a month shows the count but no owed line', async () => {
    const user = userEvent.setup();
    render(<ExpensesPage />);

    await pickPerson(user, 'Alex');

    expect(summaryCount()).toBe('5 of 6 expenses');
    expect(screen.queryByText(/owes you|You owe Alex|Settled up/)).not.toBeInTheDocument();
  });

  it('falls back to All time when the picked month disappears', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ExpensesPage />);

    await pickMonth(user, PREV_LABEL);
    mockExpenses([C2, C1]);
    rerender(<ExpensesPage />);

    expect(monthSelect()).toHaveTextContent('All time');
    expect(screen.queryByRole('button', { name: 'Clear month filter' })).not.toBeInTheDocument();
    expect(listed().sort()).toEqual([...CUR_DESCRIPTIONS].sort());
    expect(screen.getByText('Total This Month')).toBeInTheDocument();
  });
});
