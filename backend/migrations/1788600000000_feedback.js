exports.shorthands = undefined;

// Feedback from players (bugs, ideas). Deleting an account keeps the feedback but detaches it from the user.
exports.up = (pgm) => {
  pgm.createTable('feedback', {
    id: 'id',
    user_id: { type: 'integer', references: 'users', onDelete: 'set null' },
    category: { type: 'varchar(10)', notNull: true },
    message: { type: 'text', notNull: true },
    // The device and page help when tracing a bug
    page: { type: 'varchar(200)' },
    user_agent: { type: 'varchar(300)' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('feedback');
};
