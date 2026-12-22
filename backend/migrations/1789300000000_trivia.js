exports.shorthands = undefined;

// Trivia quiz: played games, the players' results (records, statistics), and how many times each player has had each
// question, so that the draw can prefer new ones
exports.up = (pgm) => {
  pgm.createTable('trivia_games', {
    id: 'id',
    room_code: { type: 'varchar(4)', notNull: true },
    question_count: { type: 'integer', notNull: true },
    solo: { type: 'boolean', notNull: true, default: false },
    winner_user_id: { type: 'integer', references: 'users', onDelete: 'set null' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('trivia_game_players', {
    id: 'id',
    game_id: { type: 'integer', notNull: true, references: 'trivia_games', onDelete: 'cascade' },
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    score: { type: 'integer', notNull: true, default: 0 },
    correct: { type: 'integer', notNull: true, default: 0 },
    // How many times the player's number guess was the closest
    closest: { type: 'integer', notNull: true, default: 0 },
    answered: { type: 'integer', notNull: true, default: 0 },
    // Total answer time (for the average answer time)
    answer_ms: { type: 'bigint', notNull: true, default: 0 },
    placement: { type: 'integer', notNull: true, default: 1 },
  });
  pgm.addConstraint('trivia_game_players', 'trivia_game_players_unique', { unique: ['game_id', 'user_id'] });
  pgm.createIndex('trivia_game_players', 'user_id');

  pgm.createTable('trivia_seen', {
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    question_id: { type: 'varchar(60)', notNull: true },
    times: { type: 'integer', notNull: true, default: 1 },
  });
  pgm.addConstraint('trivia_seen', 'trivia_seen_pkey', { primaryKey: ['user_id', 'question_id'] });
};

exports.down = (pgm) => {
  pgm.dropTable('trivia_seen');
  pgm.dropTable('trivia_game_players');
  pgm.dropTable('trivia_games');
};
