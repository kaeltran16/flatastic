jest.mock('web-push', () => ({
  __esModule: true,
  default: { setVapidDetails: jest.fn(), sendNotification: jest.fn() },
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));
jest.mock('@/lib/supabase/server');

import { sendNotificationToUser, subscribeUser } from '@/app/pwa-nextjs/actions';
import { createClient } from '@/lib/supabase/server';

const mockedCreateClient = createClient as jest.MockedFunction<typeof createClient>;

const validSub = {
  endpoint: 'https://push.example.com/abc',
  keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
} as any;

function buildSupabaseMock(opts: {
  user: { id: string } | null;
  upsert?: jest.Mock;
}) {
  const upsert =
    opts.upsert ??
    jest.fn().mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: { id: 'sub-1' }, error: null }),
      }),
    });
  return {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: opts.user },
        error: opts.user ? null : { message: 'no session' },
      }),
    },
    from: jest.fn().mockReturnValue({ upsert }),
    __upsert: upsert,
  } as any;
}

describe('subscribeUser', () => {
  beforeEach(() => jest.clearAllMocks());

  it('rejects when unauthenticated', async () => {
    mockedCreateClient.mockResolvedValue(buildSupabaseMock({ user: null }));
    const result = await subscribeUser(validSub, 'UA');
    expect(result).toEqual({ success: false, error: 'unauthenticated' });
  });

  it('uses the authenticated user id, not any client-supplied value', async () => {
    const supabase = buildSupabaseMock({ user: { id: 'real-user' } });
    mockedCreateClient.mockResolvedValue(supabase);

    await subscribeUser(validSub, 'UA');

    expect(supabase.__upsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'real-user', endpoint: validSub.endpoint }),
      expect.objectContaining({ onConflict: 'endpoint' })
    );
  });

  it('rejects malformed subscription payloads', async () => {
    mockedCreateClient.mockResolvedValue(buildSupabaseMock({ user: { id: 'real-user' } }));
    const bad = { endpoint: 'not-a-url', keys: { p256dh: '', auth: '' } } as any;
    const result = await subscribeUser(bad, 'UA');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/invalid|validation/i);
  });
});

describe('push payload display options', () => {
  const webpush = jest.requireMock('web-push').default;

  function mockSubscriptions() {
    const query: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockResolvedValue({
        data: [{ endpoint: validSub.endpoint, p256dh: 'p', auth: 'a' }],
        error: null,
      }),
    };
    mockedCreateClient.mockResolvedValue({ from: jest.fn(() => query) } as any);
  }

  const sentPayload = (call = 0) =>
    JSON.parse(webpush.sendNotification.mock.calls[call][1]);

  beforeEach(() => {
    jest.clearAllMocks();
    webpush.sendNotification.mockResolvedValue({});
    mockSubscriptions();
  });

  it('gives each notification its own tag so a newer push does not replace an older one', async () => {
    await sendNotificationToUser('u1', 'A', 'a', { notificationId: 'n1' });
    await sendNotificationToUser('u1', 'B', 'b', { notificationId: 'n2' });
    await sendNotificationToUser('u1', 'C', 'c');
    await sendNotificationToUser('u1', 'D', 'd');

    const tags = [0, 1, 2, 3].map((i) => sentPayload(i).tag);
    expect(tags[0]).toBe('n1');
    expect(tags[1]).toBe('n2');
    expect(new Set(tags).size).toBe(4);
  });

  it('keeps urgent notifications on screen until the user interacts', async () => {
    await sendNotificationToUser('u1', 'A', 'a', { notificationId: 'n1', is_urgent: true });
    await sendNotificationToUser('u1', 'B', 'b', { notificationId: 'n2', is_urgent: false });

    expect(sentPayload(0).requireInteraction).toBe(true);
    expect(sentPayload(1).requireInteraction).toBe(false);
  });
});
