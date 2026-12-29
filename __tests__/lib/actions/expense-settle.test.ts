import { settleExpenseAction } from '@/lib/actions/expense';
import { createClient } from '@/lib/supabase/server';

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }));
jest.mock('next/cache', () => ({ revalidateTag: jest.fn() }));

const expense = {
  id: 'expense',
  household_id: 'home',
  paid_by: 'payee',
  expense_splits: [
    { id: 'split-payee', user_id: 'payee', is_settled: true },
    { id: 'split-dana', user_id: 'dana', is_settled: false },
    { id: 'split-sam', user_id: 'sam', is_settled: false },
  ],
};

function signInAs(userId: string, rlsBlocks = false) {
  const updatedIds: string[][] = [];
  (createClient as jest.Mock).mockResolvedValue({
    auth: {
      getUser: async () => ({ data: { user: { id: userId } }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({ single: async () => ({ data: expense, error: null }) }),
      }),
      update: () => ({
        in: (_column: string, ids: string[]) => {
          updatedIds.push(ids);
          return {
            select: async () => ({
              data: rlsBlocks ? [] : ids.map((id) => ({ id })),
              error: null,
            }),
          };
        },
      }),
    }),
  });
  return updatedIds;
}

describe('settleExpenseAction', () => {
  it.each([
    ['one split when given its id', 'split-sam', ['split-sam']],
    ['every open split without an id', undefined, ['split-dana', 'split-sam']],
  ])('lets the payer settle %s', async (_name, splitId, expected) => {
    const updatedIds = signInAs('payee');

    const result = await settleExpenseAction('expense', splitId);

    expect(result.success).toBe(true);
    expect(updatedIds).toEqual([expected]);
  });

  it.each([
    ['a non-payer confirming a split', 'dana', 'split-sam'],
    ['a split that is already settled', 'payee', 'split-payee'],
    ['a split from another expense', 'payee', 'split-elsewhere'],
  ])('rejects %s', async (_name, userId, splitId) => {
    const updatedIds = signInAs(userId);

    const result = await settleExpenseAction('expense', splitId);

    expect(result.success).toBe(false);
    expect(updatedIds).toEqual([]);
  });

  it('reports failure when rls updates no rows', async () => {
    signInAs('payee', true);

    const result = await settleExpenseAction('expense', 'split-sam');

    expect(result.success).toBe(false);
  });
});
