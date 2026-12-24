import { z } from 'zod';
import { EXTRAS, QUIZ_LEVELS } from '../../../shared/flags';
import { BOT_LEVELS } from '../../../shared/shuffleboard';
import { BOWLS } from '../../../shared/ten';
import { THROWABLES, TOPICS, TRIVIA_GAMES } from '../../../shared/trivia';
import type {
  FlagClientPayloads, KnockoutClientPayloads, KpslClientPayloads, ShuffleboardClientPayloads, TriviaClientPayloads,
} from '../../../shared/socketEvents';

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
  'ready:goOn': roomOnly,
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
  'fq:goOn': noPayload,
  'fq:toLobby': noPayload,
  'fq:answer': z.object({ index: z.number().int(), value: z.union([z.string().max(200), z.number(), z.boolean()]) }),
  'fq:hint': z.object({ index: z.number().int(), type: z.enum(['letters', 'fifty']) }),
  'chat:send': z.object(chat),
} satisfies { [E in keyof FlagClientPayloads]: z.ZodType<FlagClientPayloads[E]> };

const triviaSettings = z.object({ game: optional(z.enum(TRIVIA_GAMES)), count: optional(z.number()), explain: optional(z.boolean()) });

export const triviaSchemas = {
  'tv:create': z.object({ solo: optional(z.boolean()) }),
  'tv:join': z.object({ roomCode }),
  'tv:leave': noPayload,
  'tv:settings': z.object({ settings: triviaSettings.catch({}) }),
  'tv:start': z.object({ settings: optional(triviaSettings) }),
  'tv:openingAnswer': z.object({ value: z.number().int().min(-1).max(60_000) }),
  'tv:chip': z.object({ topic: z.enum(TOPICS), value: z.number().int(), secret: z.boolean() }),
  'tv:chipsDone': noPayload,
  'tv:pickTopic': z.object({ topic: z.enum(TOPICS), boost: optional(z.boolean()) }),
  // The form of the answer depends on the question, and is checked against it in games/trivia/kinds.ts
  'tv:answer': z.object({ index: z.number().int(), value: z.union([z.number(), z.boolean(), z.array(z.number().int()).max(6)]) }),
  'tv:open': z.object({ turn: z.number().int(), option: z.number().int().min(0).max(BOWLS - 1) }),
  'tv:stop': z.object({ turn: z.number().int() }),
  'tv:throw': z.object({ to: z.number().int(), what: z.enum(THROWABLES) }),
  'tv:pause': noPayload,
  'tv:ready': z.object({ ready: z.boolean() }),
  'tv:goOn': noPayload,
  'tv:toLobby': noPayload,
  'chat:send': z.object(chat),
} satisfies { [E in keyof TriviaClientPayloads]: z.ZodType<TriviaClientPayloads[E]> };

const shuffleboardSettings = z.object({ target: optional(z.number()), level: optional(z.enum(BOT_LEVELS)) });
// The numbers of a throw. Their limits come from the table and are checked in the game.
const thousandths = z.number().int().min(-20_000).max(20_000);

export const shuffleboardSchemas = {
  'sb:create': z.object({ solo: optional(z.boolean()) }),
  'sb:join': z.object({ roomCode }),
  'sb:leave': noPayload,
  'sb:settings': z.object({ settings: shuffleboardSettings.catch({}) }),
  'sb:start': z.object({ settings: optional(shuffleboardSettings) }),
  'sb:throw': z.object({ index: z.number().int(), shot: z.tuple([thousandths, thousandths, thousandths, thousandths, thousandths]) }),
  'sb:aim': z.object({ x: thousandths, y: thousandths }),
  'sb:shown': z.object({ index: z.number().int().min(0) }),
  'sb:pause': noPayload,
  'sb:ready': z.object({ ready: z.boolean() }),
  'sb:goOn': noPayload,
  'sb:toLobby': noPayload,
  'chat:send': z.object(chat),
} satisfies { [E in keyof ShuffleboardClientPayloads]: z.ZodType<ShuffleboardClientPayloads[E]> };

const knockoutSettings = z.object({ mode: optional(z.enum(['classic', 'extended'])), wins: optional(z.number()) });
const match = z.number().int().min(1).max(7);

export const knockoutSchemas = {
  'ko:create': noPayload,
  'ko:join': z.object({ roomCode }),
  'ko:leave': noPayload,
  'ko:settings': z.object({ settings: knockoutSettings.catch({}) }),
  'ko:start': z.object({ settings: optional(knockoutSettings) }),
  'ko:guess': z.object({ match, side: z.union([z.literal(0), z.literal(1)]) }),
  'ko:pick': z.object({ match, round: z.number().int().min(1), symbol: z.string().max(16) }),
  'ko:addBot': noPayload,
  'ko:removeBot': z.object({ userId: z.number().int() }),
  'ko:pause': noPayload,
  'ko:ready': z.object({ ready: z.boolean() }),
  'ko:goOn': noPayload,
  'ko:toLobby': noPayload,
  'chat:send': z.object(chat),
} satisfies { [E in keyof KnockoutClientPayloads]: z.ZodType<KnockoutClientPayloads[E]> };

// The shared check: returns the checked data or null (the message is dropped)
export function parsePayload<S extends z.ZodType>(schema: S, payload: unknown): z.output<S> | null {
  const result = schema.safeParse(payload);
  return result.success ? result.data : null;
}
