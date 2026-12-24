import { API_URL } from '../config';

// The login has expired or is invalid; the caller should log the user out
export class AuthError extends Error {}
// The server got the request and said no. status is the number of the answer, e.g. 409 when the thing is over.
export class Refused extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

// What the player is told instead of the words of the browser, such as "Failed to fetch"
export const NO_CONNECTION = 'No connection to the server. Check your internet and try again.';
export const NO_ANSWER = 'The server isn’t answering right now. Try again in a moment.';
// The server did not get the message, or its answer was lost
export const isLostOnTheWay = (err: unknown) => err instanceof Error && (err.message === NO_CONNECTION || err.message === NO_ANSWER);

interface RequestOptions {
  token?: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  // Told when the server refuses without a reason of its own
  failed?: string;
}

// Every request to the REST API goes through this, so that its errors can always be shown to the player
export async function request<T>(path: string, { token, method = 'GET', body, failed = 'Something went wrong. Please try again.' }: RequestOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(NO_CONNECTION);
  }
  // 401 = the login is no longer valid (expired, revoked, or the account was deleted). 403 = not allowed to do this (e.g. a
  // wrong current password), in which case the server's message is shown.
  if (token && res.status === 401) throw new AuthError('Your login has expired. Please log in again.');
  // When the server is down, the host answers with a web page of its own
  const data = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (data === null) throw new Error(NO_ANSWER);
  if (!res.ok) throw new Refused(data.error || failed, res.status);
  return data;
}
