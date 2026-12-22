exports.shorthands = undefined;

// Faults in the browsers of the players (src/monitoring/clientFaults.ts): one row for each kind of fault and how many times
// it has happened. There is no column for a user, an address or a room.
exports.up = (pgm) => {
  pgm.createTable('client_faults', {
    id: 'id',
    fingerprint: { type: 'varchar(64)', notNull: true, unique: true },
    kind: { type: 'varchar(10)', notNull: true },
    message: { type: 'varchar(200)', notNull: true },
    // Where in the code: file:line:column, the innermost first
    places: { type: 'varchar(400)', notNull: true },
    page: { type: 'varchar(100)', notNull: true },
    device: { type: 'varchar(40)', notNull: true },
    // The release that the fault was last seen in
    version: { type: 'varchar(12)', notNull: true },
    count: { type: 'integer', notNull: true, default: 1 },
    first_seen: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    last_seen: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('client_faults');
};
