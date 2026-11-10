import { createSystemClient } from '@/lib/supabase/system';
import { isValidWebhookSecret } from '@/lib/utils/webhook-auth';
import { TZDate } from '@date-fns/tz';
import { endOfDay } from 'date-fns';
import { NextResponse } from 'next/server';

// 'followup' re-nudges chores still pending later the same evening
const STAGES = {
  initial: {
    title: '⏰ Chore Expiring Today',
    message: (name: string, dueTime: string) =>
      `"${name}" expires today at ${dueTime}. Please complete it before it's overdue!`,
    type: 'chore_expiring',
  },
  followup: {
    title: '⚠️ Chore Still Pending',
    message: (name: string, dueTime: string) =>
      `"${name}" is still not done and becomes overdue at ${dueTime}.`,
    type: 'chore_followup',
  },
} as const;

type Stage = keyof typeof STAGES;

export async function GET(request: Request) {
  try {
    if (!isValidWebhookSecret(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const stageParam = new URL(request.url).searchParams.get('stage') ?? 'initial';
    if (!Object.hasOwn(STAGES, stageParam)) {
      return NextResponse.json(
        { error: `Unknown stage "${stageParam}"` },
        { status: 400 }
      );
    }
    const stage = STAGES[stageParam as Stage];

    const supabase = await createSystemClient();

    const now = new Date();
    const nowISO = now.toISOString();

    // Create current time in Ho Chi Minh timezone and get end of day
    const nowHCMC = new TZDate(now, 'Asia/Ho_Chi_Minh');
    const endOfTodayHCMC = endOfDay(nowHCMC);
    const endOfTodayISO = endOfTodayHCMC.toISOString();

    // Find chores that expire today (due before end of today, but not already overdue)
    const { data: choresExpiringToday, error: choreError } = await supabase
      .from('chores')
      .select(
        `
        id,
        name,
        description,
        due_date,
        assigned_to,
        household_id,
        profiles!chores_assigned_to_fkey(full_name, email)
      `
      )
      .eq('status', 'pending')
      .lte('due_date', endOfTodayISO)
      .gte('due_date', nowISO) // Not already overdue
      .not('assigned_to', 'is', null);

    if (choreError) throw choreError;

    let notificationsSent = 0;

    // Send notifications for chores expiring today
    if (choresExpiringToday && choresExpiringToday.length > 0) {
      for (const chore of choresExpiringToday) {
        const dueDate = new Date(chore.due_date!);
        const dueTime = dueDate.toLocaleTimeString('en-US', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });

        if (!chore.assigned_to) {
          console.log('No assigned to found for chore', chore.id);
          continue;
        }

        const { error: notifError } = await supabase.rpc(
          'create_notification_with_push',
          {
            p_user_id: chore.assigned_to,
            p_household_id: chore.household_id,
            p_title: stage.title,
            p_message: stage.message(chore.name, dueTime),
            p_type: stage.type,
            p_is_urgent: true,
          }
        );

        if (notifError) {
          console.error('Error sending expiration notification:', notifError);
        } else {
          notificationsSent++;
        }
      }
    }

    return Response.json({
      success: true,
      stage: stageParam,
      notifications_sent: notificationsSent,
      chores_expiring_today: choresExpiringToday?.length || 0,
      timestamp: nowISO,
      end_of_day_hcmc: endOfTodayISO,
      timezone: 'Asia/Ho_Chi_Minh',
    });
  } catch (error: any) {
    console.error('Error sending chore expiration reminders:', error);
    return Response.json(
      {
        success: false,
        error: error.message,
      },
      { status: 500 }
    );
  }
}
