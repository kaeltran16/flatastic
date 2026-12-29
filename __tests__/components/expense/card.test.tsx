import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ExpenseCard from '@/components/expense/card';
import type { Profile } from '@/lib/supabase/schema.alias';
import type { ExpenseWithDetails } from '@/lib/supabase/types';

const members = [
  { id: 'payee', full_name: 'Pat' },
  { id: 'dana', full_name: 'Dana' },
  { id: 'sam', full_name: 'Sam' },
] as Profile[];

const expense = {
  id: 'expense',
  description: 'Internet',
  amount: 60,
  date: '2026-11-01',
  category: 'utilities',
  household_id: 'home',
  paid_by: 'payee',
  payer: members[0],
  your_share: 20,
  status: 'pending',
  // the payer's own share is settled when the expense is created
  splits: members.map((m) => ({
    id: `split-${m.id}`,
    user_id: m.id,
    amount_owed: 20,
    is_settled: m.id === 'payee',
  })),
} as unknown as ExpenseWithDetails;

function renderCard(currentUser: Profile, onSettle = jest.fn()) {
  render(
    <ExpenseCard
      expense={expense}
      currentUser={currentUser}
      householdMembers={members}
      onSettle={onSettle}
    />
  );
  return onSettle;
}

describe('ExpenseCard shared expense', () => {
  it('lets the payee confirm one member at a time', () => {
    const onSettle = renderCard(members[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Mark Received' }));
    const rowButtons = screen
      .getAllByText('Mark Received')
      .filter((el) => el.closest('[role="dialog"]'));
    expect(rowButtons).toHaveLength(2);

    fireEvent.click(rowButtons[1]);
    expect(screen.getByText(/\$20\.00 from Sam as received/)).toBeInTheDocument();
    expect(onSettle).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenCalledWith(expense, 'split-sam');
  });

  it('does not let a debtor confirm for others', () => {
    renderCard(members[1]);

    fireEvent.click(screen.getByRole('button', { name: 'Pay $20.00' }));

    expect(screen.queryByText('Mark Received')).not.toBeInTheDocument();
  });
});
