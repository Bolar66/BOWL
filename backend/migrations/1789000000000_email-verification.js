exports.shorthands = undefined;

// E-mail verification: users.email holds only a verified address. A new address waits in this table until the
// user opens the verification link. Addresses stored before this are treated as verified.
exports.up = (pgm) => {
  pgm.createTable('email_verifications', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    email: { type: 'varchar(254)', notNull: true },
    // Only a hash of the token in the link is stored, as in password reset
    token_hash: { type: 'varchar(64)', notNull: true, unique: true },
    expires_at: { type: 'timestamptz', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('email_verifications', 'user_id');
};

exports.down = (pgm) => {
  pgm.dropTable('email_verifications');
};
