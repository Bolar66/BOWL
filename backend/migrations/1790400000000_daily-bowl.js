exports.shorthands = undefined;

// The Daily Bowl. The tasks of a day are drawn once and kept, so that they stay the same for everyone even if the server starts
// again or the questions change in the middle of the day. A player has one answer to each task.
exports.up = (pgm) => {
  pgm.createTable('daily_bowls', {
    day: { type: 'date', primaryKey: true },
    tasks: { type: 'jsonb', notNull: true },
  });
  pgm.createTable('daily_answers', {
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    day: { type: 'date', notNull: true, references: 'daily_bowls' },
    task: { type: 'smallint', notNull: true },
    value: { type: 'jsonb', notNull: true },
    credit: { type: 'smallint', notNull: true },
  }, { constraints: { primaryKey: ['user_id', 'day', 'task'] } });
};

exports.down = (pgm) => {
  pgm.dropTable('daily_answers');
  pgm.dropTable('daily_bowls');
};
