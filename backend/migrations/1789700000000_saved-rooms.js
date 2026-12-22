exports.shorthands = undefined;

// Rooms that were in use when the server stopped (src/games/savedRooms.ts). The next server takes a room from here when one
// of its players comes back, and what nobody came back for is deleted in minutes.
exports.up = (pgm) => {
  pgm.createTable('saved_rooms', {
    game: { type: 'varchar(10)', notNull: true, primaryKey: true },
    code: { type: 'varchar(8)', notNull: true, primaryKey: true },
    state: { type: 'jsonb', notNull: true },
    saved_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('saved_rooms');
};
