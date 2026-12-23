exports.shorthands = undefined;

// The privacy page promises that deleting an account deletes everything connected to it. Feedback used to stay without
// the name of its sender, so the feedback of accounts that are already gone is deleted here.
exports.up = (pgm) => {
  pgm.sql('DELETE FROM feedback WHERE user_id IS NULL');
  pgm.dropConstraint('feedback', 'feedback_user_id_fkey');
  pgm.addConstraint('feedback', 'feedback_user_id_fkey', {
    foreignKeys: { columns: 'user_id', references: 'users(id)', onDelete: 'CASCADE' },
  });
  pgm.alterColumn('feedback', 'user_id', { notNull: true });
};

exports.down = (pgm) => {
  pgm.alterColumn('feedback', 'user_id', { notNull: false });
  pgm.dropConstraint('feedback', 'feedback_user_id_fkey');
  pgm.addConstraint('feedback', 'feedback_user_id_fkey', {
    foreignKeys: { columns: 'user_id', references: 'users(id)', onDelete: 'SET NULL' },
  });
};
