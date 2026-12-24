import { createPractice, type Hand, type PlayingStyle, type PracticeReply } from '../../../shared/mind';
import { record } from '../xray/log';
import { AuthError, NO_ANSWER, NO_CONNECTION, request } from './request';

// The bowl of the practice game. It is on the server, or in the browser when there is no connection: the game is the same,
// but only the server can save the result.
export interface Opponent {
  seal: string | null;
  best: { won: number; lost: number } | null;
  offline: boolean;
  play: (round: number, hand: Hand) => Promise<PracticeReply>;
}

const RETRIES = 3;
const RETRY_MS = 1200;
const lostOnTheWay = (err: unknown) => err instanceof Error && (err.message === NO_CONNECTION || err.message === NO_ANSWER);

export async function meetTheBowl(token: string): Promise<Opponent> {
  try {
    const { game, seal, best } = await request<{ game: string; seal: string | null; best: Opponent['best'] }>('/practice', { token, method: 'POST' });
    record('/practice', false, 'POST /practice', { game, seal, best });
    // The server gives the same answer to the same hand, so a hand can be sent again
    const play = async (round: number, hand: Hand, left = RETRIES): Promise<PracticeReply> => {
      try {
        record('/practice', true, 'POST /practice/hand', { game, round, hand });
        const reply = await request<PracticeReply>('/practice/hand', { token, method: 'POST', body: { game, round, hand } });
        record('/practice', false, 'POST /practice/hand', reply);
        return reply;
      } catch (err) {
        if (!left || !lostOnTheWay(err)) throw err;
        await new Promise(done => setTimeout(done, RETRY_MS));
        return play(round, hand, left - 1);
      }
    };
    return { seal, best, offline: false, play: (round, hand) => play(round, hand) };
  } catch (err) {
    if (err instanceof AuthError || !lostOnTheWay(err)) throw err;
    const practice = await createPractice();
    return { seal: practice.seal, best: null, offline: true, play: (_round, hand) => practice.play(hand) };
  }
}

export const getPlayingStyle = (token: string) => request<PlayingStyle>('/practice/style', { token });
