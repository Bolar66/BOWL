exports.shorthands = undefined;

// Security: revoking login tokens, and unique usernames.
exports.up = (pgm) => {
  // Raised when the password is changed or reset: older tokens stop working
  pgm.addColumns('users', {
    token_version: { type: 'integer', notNull: true, default: 0 },
  });
  // The app compares usernames ignoring case, but two requests at the same time could still create "Ville"
  // and "ville". The index prevents that in the database.
  pgm.createIndex('users', 'LOWER(username)', { name: 'users_username_lower_unique', unique: true });
};

exports.down = (pgm) => {
  pgm.dropIndex('users', 'LOWER(username)', { name: 'users_username_lower_unique' });
  pgm.dropColumns('users', ['token_version']);
};
