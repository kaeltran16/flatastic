import React from 'react';
import { render, screen } from '@testing-library/react';
import BalanceCard from '@/components/payment/balance-card';
import type { Balance } from '@/lib/supabase/types';

const balance = {
  fromUser: { id: 'debtor', full_name: 'Dana' },
  toUser: { id: 'payee', full_name: 'Pat' },
  amount: 70,
  related_splits: [
    {
      id: 'split',
      amount_owed: 20,
      expense: { description: 'Internet', date: '2026-11-01', amount: 40 },
    },
  ],
} as unknown as Balance;

describe('BalanceCard settle action', () => {
  it.each([
    ['net', 'payee', true],
    ['all', 'payee', true],
    // a split row must not offer to confirm the whole balance
    ['individual', 'payee', false],
    ['net', 'debtor', false],
    ['net', 'bystander', false],
  ] as const)('%s card for %s: Mark Received shown = %s', (variant, userId, shown) => {
    render(
      <BalanceCard
        balance={balance}
        currentUserId={userId}
        onSettle={jest.fn()}
        variant={variant}
      />
    );

    expect(screen.queryAllByText('Mark Received').length > 0).toBe(shown);
  });
});
