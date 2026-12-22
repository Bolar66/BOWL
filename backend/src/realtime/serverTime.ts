import type { Socket } from 'socket.io';
import type { TokenBucket } from './tokenBucket';

// The browser asks for the time of the server every few seconds during a game. From the answer it knows how old a message is,
// and a missing answer tells that the connection is dead, which a phone may otherwise notice only after a long time. The
// question has no content to check, so it does not go through the schemas.
export function tellTime(socket: Socket, event: string, bucket: TokenBucket) {
  socket.on(event, (ack: unknown) => {
    if (typeof ack === 'function' && bucket.take()) ack(Date.now());
  });
}
