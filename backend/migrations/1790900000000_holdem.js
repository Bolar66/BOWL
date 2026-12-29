exports.shorthands = undefined;

// Texas hold'em: played games and how the players did (statistics)
exports.up = (pgm) => {
  pgm.createTable('holdem_games', {
    id: 'id',
    room_code: { type: 'varchar(4)', notNull: true },
    // 'tournament' or 'table'
    game: { type: 'varchar(12)', notNull: true },
    hands: { type: 'integer', notNull: true },
    // How many there were at the table, with the bots
    players: { type: 'integer', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  // The winner has the first place. Equal results share it.
  pgm.createTable('holdem_game_players', {
    id: 'id',
    game_id: { type: 'integer', notNull: true, references: 'holdem_games', onDelete: 'cascade' },
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    placement: { type: 'integer', notNull: true },
    // The chips at the end of a tournament, and what was won or lost in a table game
    chips: { type: 'integer', notNull: true },
    pots_won: { type: 'integer', notNull: true },
    biggest_pot: { type: 'integer', notNull: true },
  });
  pgm.addConstraint('holdem_game_players', 'holdem_game_players_unique', { unique: ['game_id', 'user_id'] });
  pgm.createIndex('holdem_game_players', 'user_id');
};

exports.down = (pgm) => {
  pgm.dropTable('holdem_game_players');
  pgm.dropTable('holdem_games');
};
