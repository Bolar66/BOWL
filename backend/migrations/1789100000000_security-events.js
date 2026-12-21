exports.shorthands = undefined;

// Tietoturvatapahtumien loki (kirjautumisyritykset, salasanan ja sähköpostin muutokset, tilin poisto,
// pyyntörajojen ylitykset). Ei viiteavainta käyttäjään: tapahtumat säilyvät tutkintaa varten myös
// tilin poiston jälkeen, mutta poistetaan 90 päivän kuluttua. IP-osoitteesta tallennetaan vain
// HMAC-tiiviste, joten itse osoitetta ei voi lukea.
exports.up = (pgm) => {
  pgm.createTable('security_events', {
    id: 'id',
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    event: { type: 'varchar(40)', notNull: true },
    user_id: { type: 'integer' },
    username: { type: 'varchar(50)' },
    ip_hash: { type: 'varchar(64)' },
    details: { type: 'jsonb' },
  });
  pgm.createIndex('security_events', 'created_at');
  pgm.createIndex('security_events', ['user_id', 'created_at']);
  pgm.createIndex('security_events', ['event', 'created_at']);
};

exports.down = (pgm) => {
  pgm.dropTable('security_events');
};
