import type { HoldemPhase, HoldemSettings, HoldemView, OwnCards } from '../../../../shared/holdem';
import type { CardRoomInfo, OnDevice } from '../cards/types';

// What the server tells everybody at every change (games/holdem/rooms.ts)
export type HoldemRoomInfo = CardRoomInfo<HoldemPhase, HoldemSettings, HoldemView>;
export type HoldemRoom = OnDevice<HoldemRoomInfo, OwnCards>;
