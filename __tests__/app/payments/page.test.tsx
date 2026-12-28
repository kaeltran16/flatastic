import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PaymentsPage from '@/app/payments/page';
import { createClient } from '@/lib/supabase/client';

jest.mock('@/lib/actions/expense', () => ({ settlePaymentAction: jest.fn() }));

const debtor = {
  id: 'debtor',
  full_name: 'Dana',
  household_id: 'home',
  payment_link: 'https://pay.example/dana',
};
const payee = {
  id: 'payee',
  full_name: 'Pat',
  household_id: 'home',
  payment_link: 'https://pay.example/pat',
};
const split = {
  id: 'split',
  user_id: 'debtor',
  amount_owed: 20,
  is_settled: false,
  expenses: {
    id: 'expense',
    paid_by: 'payee',
    description: 'Internet',
    amount: 40,
    date: '2026-11-01',
  },
};

const rpc = jest.fn();

function signInAs(user: typeof debtor) {
  const rows: Record<string, unknown[]> = {
    profiles: [debtor, payee],
    expense_splits: [split],
    payment_notes: [],
  };
  (createClient as jest.Mock).mockReturnValue({
    auth: { getUser: async () => ({ data: { user: { id: user.id } } }) },
    rpc,
    from: (table: string) => {
      const result = { data: rows[table], error: null };
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        order: () => query,
        single: async () => ({ data: user, error: null }),
        then: (resolve: (value: typeof result) => void) => resolve(result),
      };
      return query;
    },
  });
}

describe('PaymentsPage', () => {
  beforeEach(() => {
    rpc.mockReset().mockResolvedValue({ error: null });
  });

  it('sends the reminder to the debtor and names the payee', async () => {
    signInAs(payee);
    render(<PaymentsPage />);

    const section = (
      await screen.findByText('Individual Expense Splits')
    ).closest('div')!.parentElement!;
    const remind = Array.from(section.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Remind')
    )!;
    fireEvent.click(remind);

    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'create_notification_with_push',
        expect.objectContaining({
          p_user_id: 'debtor',
          p_message: expect.stringContaining('20.00 to Pat'),
        })
      )
    );
  });

  it("opens the payee's payment link for the debtor", async () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null);
    signInAs(debtor);
    render(<PaymentsPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Settle' }));
    fireEvent.click(screen.getByRole('button', { name: /Open MoMo/ }));

    expect(open).toHaveBeenCalledWith('https://pay.example/pat', '_blank');
    open.mockRestore();
  });
});
