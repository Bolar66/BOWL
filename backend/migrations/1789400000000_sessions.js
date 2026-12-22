exports.shorthands = undefined;

// Logins: one row for each device that has logged in. A login token names its row, so logging out ends that login on the
// server too. Tokens made before this have no row; they are exchanged for new ones and expire in a week at the latest.
exports.up = (pgm) => {
  pgm.createTable('sessions', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    // A login with a password can be renewed only for a limited time after this
    started_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    // When the newest token of this login expires; after that the row is deleted
    expires_at: { type: 'timestamptz', notNull: true },
  });
  pgm.createIndex('sessions', 'user_id');
  pgm.createIndex('sessions', 'expires_at');
};

exports.down = (pgm) => {
  pgm.dropTable('sessions');
};
