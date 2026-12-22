import { TOPICS, type Topic } from '../../../../shared/trivia';
import { connectedPlayers } from '../clock';
import type { EarnedChip } from './chips';
import { clock } from './clock';
import { addToPot } from './pots';
import { pickOne, secureRandom } from './random';
import { broadcastRoom, handOf, playerEmit, publicChips, roomEmit, type Explanation, type Player, type Room } from './rooms';
import { TIMING } from './timing';

// Trivia quiz: the break before a topic is chosen. The players drop the chips they have earned where everyone sees, and
// may hide one of their secret chips in a pot.

// What a player could still do in this break
function hasMoves(room: Room, player: Player) {
  const { chips } = room;
  if (!chips || chips.done.has(player.userId)) return false;
  return chips.earned.some(c => c.userId === player.userId) || (chips.secret && !chips.hid.has(player.userId) && player.secrets.length > 0);
}
const everyoneReady = (room: Room) => !connectedPlayers(room).some(p => hasMoves(room, p));

// After the break the topics rise from the bowl
export function startChips(room: Room, { earned, secret, explain }: { earned: readonly EarnedChip[]; secret: boolean; explain: Explanation }) {
  const here = new Set(connectedPlayers(room).map(p => p.userId));
  const mine = earned.filter(c => here.has(c.userId));
  const timeMs = mine.length > 0 ? TIMING.earnedChips : TIMING.secretChips;
  room.chips = { explain, earned: mine, secret, hid: new Set(), done: new Set(), timeMs };
  if (everyoneReady(room)) { room.chips = null; clock.go(room, 'openTopics'); return; }
  room.phase = 'chips';
  const introMs = explain === 'rules' ? TIMING.rules : explain === 'secret' ? TIMING.secretRules : 0;
  room.startedAt = Date.now() + introMs;
  broadcastRoom(room);
  roomEmit(room, 'tv:chips', publicChips(room));
  clock.schedule(room, 'endChips', introMs + timeMs + TIMING.grace);
}

function dropEarned(room: Room, chip: EarnedChip, topic: Topic) {
  const chips = room.chips!;
  chips.earned = chips.earned.filter(c => c !== chip);
  room.pots = addToPot(room.pots, topic, chip.value);
  hurry(room);
  const { timeMs, remainingMs } = publicChips(room)!;
  roomEmit(room, 'tv:chipDropped', { userId: chip.userId, topic, value: chip.value, pots: room.pots, timeMs, remainingMs });
}

// When the earned chips are in their pots, the rest of their time is not waited for
function hurry(room: Room) {
  const chips = room.chips!;
  if (chips.earned.length > 0) return;
  const elapsed = Date.now() - room.startedAt;
  const timeMs = Math.max(TIMING.secretChips, elapsed + TIMING.lastSecrets);
  if (timeMs >= chips.timeMs) return;
  chips.timeMs = timeMs;
  clock.schedule(room, 'endChips', timeMs - elapsed + TIMING.grace);
}

export function dropChip(room: Room, userId: number, { topic, value, secret }: { topic: Topic; value: number; secret: boolean }) {
  const { chips } = room;
  const player = room.players.get(userId);
  if (room.phase !== 'chips' || room.paused || !chips || !player) return;
  if (secret) {
    if (!chips.secret || chips.hid.has(userId) || !player.secrets.includes(value)) return;
    chips.hid.add(userId);
    player.secrets = player.secrets.filter(v => v !== value);
    room.hidden.push({ userId, topic, value });
    // Everyone is told who hid a chip, but only the player knows where it is and how big it is
    roomEmit(room, 'tv:chipHidden', { userId });
    playerEmit(player, 'tv:hand', handOf(room, player));
  } else {
    const chip = chips.earned.find(c => c.userId === userId && c.value === value);
    if (!chip) return;
    dropEarned(room, chip, topic);
  }
  endChipsIfReady(room);
}

// No more chips from this player in this break. An earned chip has to be dropped first.
export function chipsDone(room: Room, userId: number) {
  const { chips } = room;
  if (room.phase !== 'chips' || room.paused || !chips || chips.earned.some(c => c.userId === userId)) return;
  chips.done.add(userId);
  roomEmit(room, 'tv:chipsDone', { userId });
  endChipsIfReady(room);
}

export function endChipsIfReady(room: Room) {
  if (room.phase !== 'chips' || room.paused || connectedPlayers(room).length === 0 || !everyoneReady(room)) return;
  // The explanation of the host is heard to the end
  clock.schedule(room, 'endChips', Math.max(TIMING.allAnswered, room.startedAt - Date.now()));
}

// The host throws the chips that were left in the hands to random pots
export function endChips(room: Room) {
  const { chips } = room;
  if (room.phase !== 'chips' || !chips) return;
  for (const chip of chips.earned) dropEarned(room, chip, pickOne(TOPICS, secureRandom));
  room.chips = null;
  clock.go(room, 'openTopics');
}
