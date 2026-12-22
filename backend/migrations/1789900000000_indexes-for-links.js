exports.shorthands = undefined;

// PostgreSQL does not make an index for a link between tables by itself. Without one, the statistics of a player and the
// deletion of an account read whole tables, which gets slower with every game that is played.
const LINKS = [
  ['game_players', 'user_id'],
  ['rounds', 'game_id'],
  ['round_picks', 'round_id'],
  ['round_picks', 'user_id'],
  ['games', 'host_user_id'],
  ['games', 'winner_user_id'],
  ['flag_games', 'winner_user_id'],
  ['trivia_games', 'winner_user_id'],
  ['password_resets', 'user_id'],
  ['feedback', 'user_id'],
  ['friendships', 'requester_id'],
];

exports.up = (pgm) => {
  for (const [table, column] of LINKS) pgm.createIndex(table, column);
};

exports.down = (pgm) => {
  for (const [table, column] of LINKS) pgm.dropIndex(table, column);
};
