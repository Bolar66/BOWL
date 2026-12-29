import type { FiftyTwoPhase, FiftyTwoSettings, FiftyTwoView, OwnHand } from '../../../../shared/fiftyTwo';
import type { CardRoomInfo, OnDevice } from '../cards/types';

// What the server tells everybody at every change (games/fiftyTwo/rooms.ts)
export type FiftyTwoRoomInfo = CardRoomInfo<FiftyTwoPhase, FiftyTwoSettings, FiftyTwoView>;
export type FiftyTwoRoom = OnDevice<FiftyTwoRoomInfo, OwnHand>;
