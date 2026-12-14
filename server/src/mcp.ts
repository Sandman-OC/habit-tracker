import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { milestoneName } from '@habit/shared';
import { HabitError, STREAK_HABIT, type HabitService, type LeftItem, type TickResult } from './service.ts';

/** One line naming what is still open tonight, for the assistant to relay. */
export function leftLine(left: LeftItem[]): string {
  if (left.length === 0) return 'Nothing left tonight: every habit is done or at its limit for tonight.';
  const parts = left.map((h) =>
    h.period === 'week' ? `${h.name} (${h.remaining} more this week)` : h.remaining > 1 ? `${h.name} (${h.remaining} more)` : h.name,
  );
  return `Left tonight: ${parts.join(', ')}.`;
}

function failure(err: unknown) {
  if (err instanceof HabitError) return { isError: true, content: [{ type: 'text' as const, text: err.message }] };
  throw err;
}

function checkInText(r: TickResult): string {
  const tier = r.tier ? r.tier.name : 'none';
  if (r.alreadyCheckedIn) {
    return [
      `Already checked in tonight (${r.night}). Streak: night ${r.nightNumber}, tier ${tier}. Nothing new was recorded.`,
      leftLine(r.left),
    ].join('\n');
  }
  return [
    `Checked in for ${r.night}. Night ${r.nightNumber}, tier ${tier}.`,
    r.milestone ? `Milestone reached: ${milestoneName(r.nightNumber!)}.` : `${r.next!.remaining} more to ${r.next!.name} (${r.next!.nights}).`,
    `Hype line to relay: ${r.hype}`,
    leftLine(r.left),
  ].join('\n');
}

function logText(r: TickResult): string {
  const h = r.habit;
  const count = h.period === 'week' ? `${h.week} of ${h.targetCount} this week` : `${h.tonight} of ${h.targetCount} tonight`;
  const head = r.alreadyCheckedIn
    ? `${h.name} is already logged tonight (${count}); it counts at most ${h.perNight} a night. Nothing new was recorded.`
    : r.checkin.extra
      ? `Logged ${h.name}: ${count}, an extra past the target.`
      : h.met
        ? `Logged ${h.name}: ${count}. Target met.`
        : `Logged ${h.name}: ${count}.`;
  return [head, leftLine(r.left)].join('\n');
}

function tickData(r: TickResult) {
  return {
    alreadyCheckedIn: r.alreadyCheckedIn,
    night: r.night,
    habit: r.habit,
    extra: r.checkin.extra,
    left: r.left,
    nightNumber: r.nightNumber,
    tier: r.tier,
    milestone: r.milestone,
    next: r.next,
    hype: r.hype,
  };
}

/** The AI-facing side of the app: the tools a chat assistant may call. */
export function createMcpServer(service: HabitService): McpServer {
  const server = new McpServer({ name: 'habit-tracker', version: '0.1.0' });
  const habits = service.habitList();
  const habitIds = habits.map((h) => h.id) as [string, ...string[]];

  server.registerTool(
    'check_in',
    {
      title: 'Check in for tonight',
      description:
        "Records tonight's evening check-in when the person says they are checking in. " +
        'Safe to call twice: a second call the same night records nothing and says so. ' +
        'Relay the returned hype line and what is left tonight to the person.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      try {
        const r = service.checkIn('chat');
        return { content: [{ type: 'text' as const, text: checkInText(r) }], structuredContent: tickData(r) };
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'log_habit',
    {
      title: 'Log a habit for tonight',
      description:
        'Ticks off one habit when the person says they did it, such as "gym done" or "sent a job application". ' +
        `Pick the habit they mean from: ${habits.map((h) => `${h.id} (${h.name})`).join(', ')}. ` +
        // The person's own word for softdev practice is "cooking", which a model would otherwise read as food prep.
        (habitIds.includes('softdev')
          ? 'The person calls softdev practice "cooking": "did my cooking" means softdev, not food-prep, which is preparing meals. '
          : '') +
        'Each call records one tick. Habits limited to once a night record nothing on a repeat and say so; ' +
        'job applications record every call, so call it once per application. ' +
        'For the evening check-in, use check_in instead. Relay the returned line to the person.',
      inputSchema: { habit: z.enum(habitIds).describe('The habit the person did') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ habit }) => {
      try {
        const r = service.checkIn('chat', habit);
        const text = habit === STREAK_HABIT ? checkInText(r) : logText(r);
        return { content: [{ type: 'text' as const, text }], structuredContent: tickData(r) };
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'streak_status',
    {
      title: 'Streak status',
      description:
        'Reads the current streak, tier, next milestone, whether tonight is checked in and which habits are left tonight. Changes nothing.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const s = service.status();
      const tier = s.tier ? s.tier.name : 'none';
      const text = [
        `Tonight (${s.night}): ${s.streak.doneTonight ? 'checked in' : 'not checked in yet'}.`,
        `Streak ${s.streak.current}, best ${s.streak.best}, tier ${tier}.`,
        `${s.next.remaining} more to ${s.next.name} (${s.next.nights}).`,
        leftLine(s.left),
      ].join('\n');
      return { content: [{ type: 'text' as const, text }], structuredContent: { ...s } };
    },
  );

  return server;
}

/**
 * Answers one HTTP request to /mcp. It runs stateless: each request gets a
 * fresh server and transport, so no session survives a restart and nothing
 * needs cleaning up.
 */
export async function handleMcpRequest(service: HabitService, request: Request): Promise<Response> {
  const server = createMcpServer(service);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
