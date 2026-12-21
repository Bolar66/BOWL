import { z } from 'zod';
import { EXTRAS, QUIZ_LEVELS } from '../../../shared/flags';
import type { FlagClientPayloads, KpslClientPayloads } from '../../../shared/socketEvents';

// Schemas for socket messages: every message from the browser is checked with these before its handler runs.
// A message of the wrong shape (e.g. a symbol as a number, or a missing room code) is dropped completely, so
// the handlers get data of the right type and do not have to guess.
//
// In settings, a wrong field does not drop the whole message: the field is left out (.catch) and the server
// uses the current or default value. Old settings saved in a browser, for example, do not stop anyone from
// playing. The limits of the values (e.g. 1–10 wins) are still checked in the games' sanitizeSettings
// functions.
//
// `satisfies` ties the schemas to the shared types (shared/socketEvents.ts): if the shape sent by the
// frontend changes, the compiler reports that the schema no longer matches it.

const roomCode = z.string().max(32);
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

const chat = {
  text: optional(z.string()),
  emote: optional(z.string().max(32)),
};

const kpslSettings = {
  mode: optional(z.enum(['classic', 'extended'])),
  winsRequired: optional(z.number()),
  speed: optional(z.enum(['fast', 'relaxed'])),
  firstRoundSeconds: optional(z.number()),
  laterRoundSeconds: optional(z.number()),
  roundGap: optional(z.number()),
};

const roomOnly = z.object({ roomCode });

export const kpslSchemas = {
  'room:join': roomOnly,
  'room:leave': roomOnly,
  'room:addBot': roomOnly,
  'room:removeBot': z.object({ roomCode, userId: z.number().int() }),
  'settings:update': z.object({ roomCode, settings: z.object(kpslSettings).catch({}) }),
  'game:start': z.object({ roomCode, ...kpslSettings }),
  'ready:submit': roomOnly,
  'ready:cancel': roomOnly,
  'game:replay': z.object({
    roomCode,
    autoStart: optional(z.boolean()),
    mode: optional(z.enum(['classic', 'extended'])),
    winsRequired: optional(z.number()),
  }),
  'pick:submit': z.object({ roomCode, symbol: z.string().max(16) }),
  'chat:send': z.object({ roomCode, ...chat }),
  'easter:light': roomOnly,
  'game:pauseToggle': roomOnly,
} satisfies { [E in keyof KpslClientPayloads]: z.ZodType<KpslClientPayloads[E]> };

// Unknown extras are left out and known ones kept (as before the schemas)
const flagSettings = z.object({
  level: optional(z.enum(QUIZ_LEVELS)),
  count: optional(z.number()),
  hints: optional(z.number()),
  extras: optional(z.array(z.string().max(20)).max(20).transform(list => EXTRAS.filter(e => list.includes(e)))),
  choiceSeconds: optional(z.number()),
  writeSeconds: optional(z.number()),
});

const noPayload = z.unknown().transform(() => undefined);

export const flagSchemas = {
  'fq:create': z.object({
    solo: optional(z.boolean()),
    level: optional(z.enum(QUIZ_LEVELS)),
    practice: optional(z.array(z.string().max(10)).max(200)),
  }),
  'fq:join': z.object({ roomCode }),
  'fq:leave': noPayload,
  'fq:settings': z.object({ settings: flagSettings.catch({}) }),
  'fq:start': z.object({ settings: optional(flagSettings) }),
  'fq:pause': noPayload,
  // A missing or odd value means "ready", as before
  'fq:ready': z.object({ ready: z.boolean().catch(true) }),
  'fq:toLobby': noPayload,
  'fq:answer': z.object({ index: z.number().int(), value: z.union([z.string().max(200), z.number(), z.boolean()]) }),
  'fq:hint': z.object({ index: z.number().int(), type: z.enum(['letters', 'fifty']) }),
  'chat:send': z.object(chat),
} satisfies { [E in keyof FlagClientPayloads]: z.ZodType<FlagClientPayloads[E]> };

// The shared check: returns the checked data or null (the message is dropped)
export function parsePayload<S extends z.ZodType>(schema: S, payload: unknown): z.output<S> | null {
  const result = schema.safeParse(payload);
  return result.success ? result.data : null;
}
