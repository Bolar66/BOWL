import { z } from 'zod';
import { EXTRAS, QUIZ_LEVELS } from '../../../shared/flags';
import type { FlagClientPayloads, KpslClientPayloads } from '../../../shared/socketEvents';

// Socket-viestien skeemat: jokainen selaimen viesti tarkistetaan näillä ennen käsittelijää.
// Väärän muotoinen viesti (esim. symbol numerona tai puuttuva huonekoodi) hylätään kokonaan, joten
// käsittelijät saavat oikean tyyppistä dataa eivätkä joudu arvailemaan.
//
// Asetuksissa väärä kenttä ei hylkää koko viestiä: se jätetään pois (.catch), ja palvelin käyttää
// nykyistä tai oletusarvoa. Näin esim. selaimeen tallennetut vanhat asetukset eivät estä pelaamista.
// Arvojen rajat (esim. 1–10 voittoa) tarkistetaan edelleen pelin sanitizeSettings-funktioissa.
//
// `satisfies` sitoo skeemat jaettuihin tyyppeihin (shared/socketEvents.ts): jos frontendin
// lähettämä muoto muuttuu, kääntäjä huomauttaa, ettei skeema enää vastaa sitä.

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

// Tuntemattomat lisätavat jätetään pois, tunnetut säilyvät (kuten ennen skeemoja)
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
  // Puuttuva tai outo arvo tarkoittaa "valmis", kuten ennenkin
  'fq:ready': z.object({ ready: z.boolean().catch(true) }),
  'fq:toLobby': noPayload,
  'fq:answer': z.object({ index: z.number().int(), value: z.union([z.string().max(200), z.number(), z.boolean()]) }),
  'fq:hint': z.object({ index: z.number().int(), type: z.enum(['letters', 'fifty']) }),
  'chat:send': z.object(chat),
} satisfies { [E in keyof FlagClientPayloads]: z.ZodType<FlagClientPayloads[E]> };

// Yhteinen tarkistus: palauttaa tarkistetun datan tai null (viesti hylätään)
export function parsePayload<S extends z.ZodType>(schema: S, payload: unknown): z.output<S> | null {
  const result = schema.safeParse(payload);
  return result.success ? result.data : null;
}
