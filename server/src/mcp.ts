import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { milestoneName } from '@habit/shared';
import { HabitError, type HabitService } from './service.ts';

/** The AI-facing side of the app: the tools a chat assistant may call. */
export function createMcpServer(service: HabitService): McpServer {
  const server = new McpServer({ name: 'habit-tracker', version: '0.1.0' });

  server.registerTool(
    'check_in',
    {
      title: 'Check in for tonight',
      description:
        "Records tonight's evening check-in when the person says they are checking in. " +
        'Safe to call twice: a second call the same night records nothing and says so. ' +
        'Relay the returned hype line to the person.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      try {
        const r = service.checkIn('chat');
        const tier = r.tier ? r.tier.name : 'none';
        const text = r.alreadyCheckedIn
          ? `Already checked in tonight (${r.night}). Streak: night ${r.nightNumber}, tier ${tier}. Nothing new was recorded.`
          : [
              `Checked in for ${r.night}. Night ${r.nightNumber}, tier ${tier}.`,
              r.milestone ? `Milestone reached: ${milestoneName(r.nightNumber)}.` : `${r.next.remaining} more to ${r.next.name} (${r.next.nights}).`,
              `Hype line to relay: ${r.hype}`,
            ].join('\n');
        return {
          content: [{ type: 'text' as const, text }],
          structuredContent: {
            alreadyCheckedIn: r.alreadyCheckedIn,
            night: r.night,
            nightNumber: r.nightNumber,
            tier: r.tier,
            milestone: r.milestone,
            next: r.next,
            hype: r.hype,
          },
        };
      } catch (err) {
        if (err instanceof HabitError) return { isError: true, content: [{ type: 'text' as const, text: err.message }] };
        throw err;
      }
    },
  );

  server.registerTool(
    'streak_status',
    {
      title: 'Streak status',
      description: "Reads the current streak, tier, next milestone and whether tonight is checked in. Changes nothing.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const s = service.status();
      const tier = s.tier ? s.tier.name : 'none';
      const text = [
        `Tonight (${s.night}): ${s.streak.doneTonight ? 'checked in' : 'not checked in yet'}.`,
        `Streak ${s.streak.current}, best ${s.streak.best}, tier ${tier}.`,
        `${s.next.remaining} more to ${s.next.name} (${s.next.nights}).`,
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
