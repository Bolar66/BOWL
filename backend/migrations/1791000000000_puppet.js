exports.shorthands = undefined;

// The puppet of the player: one character for each part of its look (shared/puppet.ts). It is longer than the present code,
// so that new parts fit in it.
exports.up = (pgm) => {
  pgm.addColumns('users', { puppet: { type: 'varchar(64)' } });
};

exports.down = (pgm) => {
  pgm.dropColumns('users', ['puppet']);
};
