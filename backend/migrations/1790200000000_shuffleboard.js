exports.shorthands = undefined;

// Shuffleboard: played games and the players' results (statistics)
exports.up = (pgm) => {
  // The names of the saved rooms' games were at most 10 characters long
  pgm.alterColumn('saved_rooms', 'game', { type: 'varchar(20)' });

  pgm.createTable('shuffleboard_games', {
    id: 'id',
    room_code: { type: 'varchar(4)', notNull: true },
    // The points that win
    target: { type: 'integer', notNull: true },
    solo: { type: 'boolean', notNull: true, default: false },
    // How well the bot played in a solo game
    bot_level: { type: 'varchar(10)' },
    // Null when the bot won
    winner_user_id: { type: 'integer', references: 'users', onDelete: 'set null' },
    rounds: { type: 'integer', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('shuffleboard_game_players', {
    id: 'id',
    game_id: { type: 'integer', notNull: true, references: 'shuffleboard_games', onDelete: 'cascade' },
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    points: { type: 'integer', notNull: true },
    best_round: { type: 'integer', notNull: true },
    // The weights of the other side that the player knocked over the edge, and the own weights left hanging over the end
    knocked_off: { type: 'integer', notNull: true },
    hangers: { type: 'integer', notNull: true },
    placement: { type: 'integer', notNull: true },
  });
  pgm.addConstraint('shuffleboard_game_players', 'shuffleboard_game_players_unique', { unique: ['game_id', 'user_id'] });
  pgm.createIndex('shuffleboard_game_players', 'user_id');
  // Deleting an account looks for the games that it won
  pgm.createIndex('shuffleboard_games', 'winner_user_id');
};

exports.down = (pgm) => {
  pgm.dropTable('shuffleboard_game_players');
  pgm.dropTable('shuffleboard_games');
  pgm.sql("DELETE FROM saved_rooms WHERE length(game) > 10");
  pgm.alterColumn('saved_rooms', 'game', { type: 'varchar(10)' });
};
