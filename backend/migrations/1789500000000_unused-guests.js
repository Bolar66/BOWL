exports.shorthands = undefined;

// Guest accounts that nobody uses are deleted (src/auth/guests.ts).
exports.up = (pgm) => {
  // Set when the player logs in and when the login is renewed, about once a day. The time of the accounts that exist now
  // starts from this migration.
  pgm.addColumns('users', {
    last_active_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  // Deleting the host of a game used to delete the whole game, also from the history of the other players
  pgm.dropConstraint('games', 'games_host_user_id_fkey');
  pgm.alterColumn('games', 'host_user_id', { notNull: false });
  pgm.addConstraint('games', 'games_host_user_id_fkey', {
    foreignKeys: { columns: 'host_user_id', references: 'users', onDelete: 'set null' },
  });
};

exports.down = (pgm) => {
  // A game without a host gets one of its players as the host; one without players cannot be shown to anyone
  pgm.sql(`UPDATE games g SET host_user_id = (SELECT MIN(p.user_id) FROM game_players p WHERE p.game_id = g.id) WHERE host_user_id IS NULL`);
  pgm.sql('DELETE FROM games WHERE host_user_id IS NULL');
  pgm.dropConstraint('games', 'games_host_user_id_fkey');
  pgm.alterColumn('games', 'host_user_id', { notNull: true });
  pgm.addConstraint('games', 'games_host_user_id_fkey', {
    foreignKeys: { columns: 'host_user_id', references: 'users', onDelete: 'cascade' },
  });
  pgm.dropColumns('users', ['last_active_at']);
};
