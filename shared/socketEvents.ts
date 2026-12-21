import type { LobbySettings, Mode } from './kpsl';
import type { QuizLevel, QuizSettings } from './flags';

// Selaimen palvelimelle lähettämät socket-viestit ja niiden sisältö. Frontend lähettää viestit näillä
// tyypeillä (kääntäjä tarkistaa nimen ja kentät), ja palvelin tarkistaa jokaisen saapuvan viestin
// zod-skeemalla, joka on sidottu samoihin tyyppeihin (backend/src/realtime/schemas.ts).
// Palvelin ei silti luota mihinkään: rajat ja oikeudet tarkistetaan aina viestin käsittelijässä.

export interface ChatInput { text?: string; emote?: string }

// Kivi-paperi-sakset (oletusnimiavaruus). Jokaisessa viestissä on huonekoodi.
export interface KpslClientPayloads {
  'room:join': { roomCode: string };
  'room:leave': { roomCode: string };
  'room:addBot': { roomCode: string };
  'room:removeBot': { roomCode: string; userId: number };
  'settings:update': { roomCode: string; settings: Partial<LobbySettings> };
  'game:start': { roomCode: string } & Partial<LobbySettings>;
  'ready:submit': { roomCode: string };
  'ready:cancel': { roomCode: string };
  'game:replay': { roomCode: string; autoStart?: boolean; mode?: Mode; winsRequired?: number };
  'pick:submit': { roomCode: string; symbol: string };
  'chat:send': { roomCode: string } & ChatInput;
  'easter:light': { roomCode: string };
  'game:pauseToggle': { roomCode: string };
}

// Lippuvisa (/flags-nimiavaruus). Huone on yhteyskohtainen, joten koodia tarvitaan vain liityttäessä.
export interface FlagClientPayloads {
  'fq:create': { solo?: boolean; level?: QuizLevel; practice?: string[] };
  'fq:join': { roomCode: string };
  'fq:leave': undefined;
  'fq:settings': { settings: Partial<QuizSettings> };
  'fq:start': { settings?: Partial<QuizSettings> };
  'fq:pause': undefined;
  'fq:ready': { ready: boolean };
  'fq:toLobby': undefined;
  'fq:answer': { index: number; value: string | number | boolean };
  'fq:hint': { index: number; type: 'letters' | 'fifty' };
  'chat:send': ChatInput;
}

// Socket.IO:n tapahtumakartat (socket.emit tarkistaa näiden mukaan viestin nimen ja sisällön)
type EventsOf<P> = { [E in keyof P]: P[E] extends undefined ? () => void : (payload: P[E]) => void };

export type KpslClientEvents = EventsOf<KpslClientPayloads>;
export type FlagClientEvents = Omit<EventsOf<FlagClientPayloads>, 'fq:create'> & {
  'fq:create': (payload: FlagClientPayloads['fq:create'], ack: (res: { roomCode: string }) => void) => void;
};

// Palvelimelta tulevia viestejä ei tyypitetä tässä (vain lähtevät); tämä vastaa Socket.IO:n oletusta
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type UntypedEvents = { [event: string]: (...args: any[]) => void };
