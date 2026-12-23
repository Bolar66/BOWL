import { purgeExpiredVerifications } from '../auth/emailVerification';
import { purgeGamesWithoutPlayers, purgeUnusedGuests } from '../auth/guests';
import { purgeExpiredResets } from '../auth/passwordReset';
import { purgeExpiredSessions } from '../auth/tokens';
import { purgeSavedRooms } from '../games/savedRooms';
import { purgeOldFaults } from '../monitoring/clientFaults';
import { purgeOldSecurityEvents } from '../security/events';
import { logger } from '../utils/logger';
import { purgeOldRequests } from './friendRequests';

// Nothing is kept without a reason (privacy): each of these deletes what is not needed any more. The limits are next to the
// queries.
const TASKS: Record<string, () => Promise<void>> = {
  logins: purgeExpiredSessions,
  'unused guest accounts': purgeUnusedGuests,
  'games without players': purgeGamesWithoutPlayers,
  'unverified addresses': purgeExpiredVerifications,
  'reset links': purgeExpiredResets,
  'security events': purgeOldSecurityEvents,
  'saved rooms': purgeSavedRooms,
  faults: purgeOldFaults,
  'friend requests': purgeOldRequests,
};

// One at a time, so that the players do not wait for the database because of this. One that fails does not stop the others.
export async function cleanUp(): Promise<void> {
  for (const [name, task] of Object.entries(TASKS)) {
    await task().catch(err => logger.error({ err, task: name }, 'clean-up failed'));
  }
}

// A free server sleeps 15 minutes after the last visitor, so it seldom reaches a full hour: the first clean-up comes soon after
// the start. By then the players have also come back to the rooms of the previous server (games/savedRooms.ts).
export const FIRST_CLEANUP_MS = 6 * 60 * 1000;
export const CLEANUP_EVERY_MS = 60 * 60 * 1000;

export function startCleanUps(): void {
  setTimeout(() => void cleanUp(), FIRST_CLEANUP_MS).unref();
  setInterval(() => void cleanUp(), CLEANUP_EVERY_MS).unref();
}
