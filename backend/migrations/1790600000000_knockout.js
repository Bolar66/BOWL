exports.shorthands = undefined;

// Knockout: played cups of rock-paper-scissors and how the players did (statistics)
exports.up = (pgm) => {
  pgm.createTable('knockout_games', {
    id: 'id',
    room_code: { type: 'varchar(4)', notNull: true },
    mode: { type: 'varchar(10)', notNull: true },
    // The rounds that win a match
    wins_required: { type: 'integer', notNull: true },
    // How many there were in the bracket, with the bots
    players: { type: 'integer', notNull: true },
    // Null when a bot won
    winner_user_id: { type: 'integer', references: 'users', onDelete: 'set null' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('knockout_game_players', {
    id: 'id',
    game_id: { type: 'integer', notNull: true, references: 'knockout_games', onDelete: 'cascade' },
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    placement: { type: 'integer', notNull: true },
    matches_won: { type: 'integer', notNull: true },
    // The matches of the others that the player guessed
    guesses: { type: 'integer', notNull: true },
    guesses_right: { type: 'integer', notNull: true },
  });
  pgm.addConstraint('knockout_game_players', 'knockout_game_players_unique', { unique: ['game_id', 'user_id'] });
  pgm.createIndex('knockout_game_players', 'user_id');
  // Deleting an account looks for the games that it won
  pgm.createIndex('knockout_games', 'winner_user_id');
};

exports.down = (pgm) => {
  pgm.dropTable('knockout_game_players');
  pgm.dropTable('knockout_games');
};
