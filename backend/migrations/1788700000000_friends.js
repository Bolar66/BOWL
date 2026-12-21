exports.shorthands = undefined;

// Friends: friend code, public profile (bio and cover picture), friendships, push subscriptions, and the
// outcome of each pick for statistics over a time range.
exports.up = (pgm) => {
  pgm.addColumns('users', {
    // Six characters without the hyphen (shown as K7M-4QX). Given to an account when it is first needed.
    friend_code: { type: 'varchar(6)', unique: true },
    bio: { type: 'varchar(80)' },
    banner_image: { type: 'text' },
  });

  pgm.createTable('friendships', {
    id: 'id',
    requester_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    addressee_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    status: { type: 'varchar(10)', notNull: true, default: 'pending' }, // 'pending' | 'accepted'
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    accepted_at: { type: 'timestamptz' },
  });
  // A pair exists only once, in either direction
  pgm.createIndex('friendships', ['LEAST(requester_id, addressee_id)', 'GREATEST(requester_id, addressee_id)'], {
    name: 'friendships_pair_unique', unique: true,
  });
  pgm.createIndex('friendships', 'addressee_id');

  pgm.createTable('push_subscriptions', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    endpoint: { type: 'text', notNull: true, unique: true },
    p256dh: { type: 'text', notNull: true },
    auth: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('push_subscriptions', 'user_id');

  // 'win' | 'loss' | 'draw'; empty on old rows
  pgm.addColumns('round_picks', { outcome: { type: 'varchar(4)' } });
};

exports.down = (pgm) => {
  pgm.dropColumns('round_picks', ['outcome']);
  pgm.dropTable('push_subscriptions');
  pgm.dropTable('friendships');
  pgm.dropColumns('users', ['friend_code', 'bio', 'banner_image']);
};
