import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BalancesSummary } from '@/components/expense/balances-summary';
import type { Balance } from '@/lib/supabase/types';

const balance = {
  fromUser: { id: 'debtor', full_name: 'Dana' },
  toUser: { id: 'payee', full_name: 'Pat' },
  amount: 70,
  related_splits: [],
} as unknown as Balance;

describe('BalancesSummary settlement', () => {
  it('lets the payee record a partial payment from the debtor', async () => {
    const onSettlePayment = jest.fn().mockResolvedValue(undefined);
    render(
      <BalancesSummary
        balances={[balance]}
        currentUserId="payee"
        onSettlePayment={onSettlePayment}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mark Received' }));

    expect(screen.getByText('Confirm Payment Received')).toBeInTheDocument();
    expect(screen.queryByText('Open MoMo')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Payment Amount'), {
      target: { value: '30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Mark Received' }));

    await waitFor(() =>
      expect(onSettlePayment).toHaveBeenCalledWith('debtor', 'payee', 30, '')
    );
  });

  it('keeps the pay flow for the debtor', () => {
    render(<BalancesSummary balances={[balance]} currentUserId="debtor" />);

    fireEvent.click(screen.getByRole('button', { name: 'Pay' }));

    expect(screen.getByText('Settle Payment')).toBeInTheDocument();
    expect(screen.getByText('Open MoMo')).toBeInTheDocument();
  });
});
