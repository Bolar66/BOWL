exports.shorthands = undefined;

// Rock-paper-scissors against the bowl that learns. A practice game is short text, one letter for each round (see
// packMoves in shared/mind.ts), and it is used for the best result and for telling how the player plays.
exports.up = (pgm) => {
  pgm.createTable('practice_games', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    won: { type: 'smallint', notNull: true },
    lost: { type: 'smallint', notNull: true },
    moves: { type: 'varchar(60)', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('practice_games', 'user_id');
};

exports.down = (pgm) => {
  pgm.dropTable('practice_games');
};
