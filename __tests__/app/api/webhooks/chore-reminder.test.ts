/**
 * @jest-environment node
 */
import { GET } from '@/app/api/webhooks/chore-reminder/route';
import { createSystemClient } from '@/lib/supabase/system';

jest.mock('@/lib/supabase/system', () => ({ createSystemClient: jest.fn() }));

const SECRET = 'test-secret';
const URL_BASE = 'https://app.test/api/webhooks/chore-reminder';

const pendingChore = {
  id: 'chore-1',
  name: 'Take out trash',
  due_date: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  assigned_to: 'user-2',
  household_id: 'household-1',
};

let rpc: jest.Mock;

function setup(chores = [pendingChore]) {
  rpc = jest.fn().mockResolvedValue({ error: null });
  const query: any = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    lte: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    not: jest.fn().mockResolvedValue({ data: chores, error: null }),
  };
  (createSystemClient as jest.Mock).mockResolvedValue({
    from: jest.fn(() => query),
    rpc,
  });
}

const call = (query = '') =>
  GET(new Request(`${URL_BASE}${query}`, { headers: { 'x-webhook-secret': SECRET } }));

describe('chore-reminder webhook', () => {
  beforeEach(() => {
    process.env.SUPABASE_WEBHOOK_SECRET = SECRET;
    setup();
  });

  it('sends the expiring-today reminder by default', async () => {
    const res = await call();

    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      'create_notification_with_push',
      expect.objectContaining({ p_user_id: 'user-2', p_type: 'chore_expiring', p_is_urgent: true })
    );
  });

  it('sends an urgent follow-up for chores still pending when stage=followup', async () => {
    const res = await call('?stage=followup');

    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(1);
    const args = rpc.mock.calls[0][1];
    expect(args).toMatchObject({ p_user_id: 'user-2', p_type: 'chore_followup', p_is_urgent: true });
    expect(args.p_message).toContain('"Take out trash"');
    expect(args.p_message).toContain('still not done');
  });

  it('rejects an unknown stage without sending anything', async () => {
    for (const stage of ['bogus', 'toString']) {
      const res = await call(`?stage=${stage}`);
      expect(res.status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects requests without the webhook secret', async () => {
    const res = await GET(new Request(`${URL_BASE}?stage=followup`));
    expect(res.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
});
