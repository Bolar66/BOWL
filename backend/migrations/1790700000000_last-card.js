exports.shorthands = undefined;

// Last Card: played games and how the players did (statistics)
exports.up = (pgm) => {
  pgm.createTable('last_card_games', {
    id: 'id',
    room_code: { type: 'varchar(4)', notNull: true },
    // The points that end the game. 0 = one round.
    target: { type: 'integer', notNull: true },
    stacking: { type: 'boolean', notNull: true },
    rounds: { type: 'integer', notNull: true },
    // How many there were at the table, with the bots
    players: { type: 'integer', notNull: true },
    // Null when a bot won
    winner_user_id: { type: 'integer', references: 'users', onDelete: 'set null' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('last_card_game_players', {
    id: 'id',
    game_id: { type: 'integer', notNull: true, references: 'last_card_games', onDelete: 'cascade' },
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    placement: { type: 'integer', notNull: true },
    // In a game of one round: the points left in the hand
    points: { type: 'integer', notNull: true },
    rounds_won: { type: 'integer', notNull: true },
  });
  pgm.addConstraint('last_card_game_players', 'last_card_game_players_unique', { unique: ['game_id', 'user_id'] });
  pgm.createIndex('last_card_game_players', 'user_id');
  // Deleting an account looks for the games that it won
  pgm.createIndex('last_card_games', 'winner_user_id');
};

exports.down = (pgm) => {
  pgm.dropTable('last_card_game_players');
  pgm.dropTable('last_card_games');
};
