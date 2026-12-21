exports.shorthands = undefined;

// Password reset: an optional e-mail address for the account and single-use reset links
exports.up = (pgm) => {
  pgm.addColumns('users', {
    email: { type: 'varchar(254)' },
  });
  // One e-mail address can belong to one account only (ignoring case)
  pgm.createIndex('users', 'LOWER(email)', { name: 'users_email_lower_unique', unique: true, where: 'email IS NOT NULL' });

  pgm.createTable('password_resets', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    // The database holds only a hash of the token in the link, not the token itself
    token_hash: { type: 'varchar(64)', notNull: true, unique: true },
    expires_at: { type: 'timestamptz', notNull: true },
    used_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('password_resets');
  pgm.dropIndex('users', 'LOWER(email)', { name: 'users_email_lower_unique' });
  pgm.dropColumns('users', ['email']);
};
