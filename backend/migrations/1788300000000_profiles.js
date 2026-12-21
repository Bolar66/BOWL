exports.shorthands = undefined;

exports.up = (pgm) => {
  // Profile picture: emoji and background colour, or an own picture (a small data URL)
  pgm.addColumns('users', {
    avatar_emoji: { type: 'varchar(16)' },
    avatar_color: { type: 'varchar(16)' },
    avatar_image: { type: 'text' },
  });

  // Stores the winner of a game, so that the win count in the profile is right for forfeited games too
  pgm.addColumns('games', {
    winner_user_id: { type: 'integer', references: 'users', onDelete: 'set null' },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns('games', ['winner_user_id']);
  pgm.dropColumns('users', ['avatar_emoji', 'avatar_color', 'avatar_image']);
};
