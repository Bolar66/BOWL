exports.shorthands = undefined;

// Anonymous usage totals: how many games were started and finished, and how many accounts were created, per day.
// The table has no user, room, IP or device columns on purpose, so a row can never be traced to a person
// (docs/adr/0006-anonymous-usage-totals.md).
exports.up = (pgm) => {
  pgm.createTable('usage_daily', {
    day: { type: 'date', notNull: true },
    metric: { type: 'varchar(40)', notNull: true },
    count: { type: 'integer', notNull: true, default: 0 },
  });
  pgm.addConstraint('usage_daily', 'usage_daily_pkey', { primaryKey: ['day', 'metric'] });
};

exports.down = (pgm) => {
  pgm.dropTable('usage_daily');
};
