import type { LastCardPhase, LastCardSettings, LastCardView, OwnCards } from '../../../../shared/lastCard';
import type { CardRoomInfo, OnDevice } from '../cards/types';

// What the server tells everybody at every change (games/lastCard/rooms.ts)
export type LastCardRoomInfo = CardRoomInfo<LastCardPhase, LastCardSettings, LastCardView>;
export type LastCardRoom = OnDevice<LastCardRoomInfo, OwnCards>;
