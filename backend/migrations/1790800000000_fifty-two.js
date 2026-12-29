exports.shorthands = undefined;

// 52: played games and how the players did (statistics)
exports.up = (pgm) => {
  pgm.createTable('fifty_two_games', {
    id: 'id',
    room_code: { type: 'varchar(4)', notNull: true },
    deals: { type: 'integer', notNull: true },
    // How many there were at the table, with the bots
    players: { type: 'integer', notNull: true },
    // The game ended at once with a straight flush
    straight_flush: { type: 'boolean', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  // The winners have the first place. Equal points share it.
  pgm.createTable('fifty_two_game_players', {
    id: 'id',
    game_id: { type: 'integer', notNull: true, references: 'fifty_two_games', onDelete: 'cascade' },
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    placement: { type: 'integer', notNull: true },
    points: { type: 'integer', notNull: true },
    // The rounds in which the player had the best hand, and the last tricks
    hands_won: { type: 'integer', notNull: true },
    tricks_won: { type: 'integer', notNull: true },
  });
  pgm.addConstraint('fifty_two_game_players', 'fifty_two_game_players_unique', { unique: ['game_id', 'user_id'] });
  pgm.createIndex('fifty_two_game_players', 'user_id');
};

exports.down = (pgm) => {
  pgm.dropTable('fifty_two_game_players');
  pgm.dropTable('fifty_two_games');
};
