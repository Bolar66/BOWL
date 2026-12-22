exports.shorthands = undefined;

// When a player last asked another one to be a friend, and whether the request was declined (src/db/friendRequests.ts). The
// friendships table only has the requests that are still open. Rows are deleted after 30 days.
exports.up = (pgm) => {
  pgm.createTable('friend_requests', {
    requester_id: { type: 'integer', notNull: true, primaryKey: true, references: 'users', onDelete: 'cascade' },
    addressee_id: { type: 'integer', notNull: true, primaryKey: true, references: 'users', onDelete: 'cascade' },
    // When the other player was last told about a request
    told_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    declined_at: { type: 'timestamptz' },
  });
  // Deleting an account looks for its rows from both sides
  pgm.createIndex('friend_requests', 'addressee_id');
};

exports.down = (pgm) => {
  pgm.dropTable('friend_requests');
};
