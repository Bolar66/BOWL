exports.shorthands = undefined;

// The trivia show has two games: the one with the pots and Ten Bowls. Their points are not alike, so the records of each
// are kept apart.
exports.up = (pgm) => {
  pgm.addColumn('trivia_games', { game: { type: 'varchar(10)', notNull: true, default: 'pots' } });
};

exports.down = (pgm) => {
  pgm.dropColumn('trivia_games', 'game');
};
