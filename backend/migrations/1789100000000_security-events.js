exports.shorthands = undefined;

// Log of security events (login attempts, password and e-mail changes, account deletion, rate limit hits).
// There is no foreign key to the user: events are kept for investigation after an account is deleted, but
// removed after 90 days. Only an HMAC of the IP address is stored, so the address itself cannot be read.
exports.up = (pgm) => {
  pgm.createTable('security_events', {
    id: 'id',
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    event: { type: 'varchar(40)', notNull: true },
    user_id: { type: 'integer' },
    username: { type: 'varchar(50)' },
    ip_hash: { type: 'varchar(64)' },
    details: { type: 'jsonb' },
  });
  pgm.createIndex('security_events', 'created_at');
  pgm.createIndex('security_events', ['user_id', 'created_at']);
  pgm.createIndex('security_events', ['event', 'created_at']);
};

exports.down = (pgm) => {
  pgm.dropTable('security_events');
};
