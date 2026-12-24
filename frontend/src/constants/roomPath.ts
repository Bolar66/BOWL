// Is the address a game room, and not the front page of a game?
export const isRoomPath = (path: string) => /^\/(room|flag-quiz|trivia|shuffleboard|knockout)\/./.test(path);
