exports.shorthands = undefined;

// Sähköpostin vahvistus: users.email sisältää vain vahvistetun osoitteen. Uusi osoite odottaa tässä
// taulussa, kunnes käyttäjä avaa vahvistuslinkin. Jo tallennetut osoitteet katsotaan vahvistetuiksi.
exports.up = (pgm) => {
  pgm.createTable('email_verifications', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'cascade' },
    email: { type: 'varchar(254)', notNull: true },
    // Vain linkin tunnisteen tiiviste tallennetaan, kuten salasanan palautuksessa
    token_hash: { type: 'varchar(64)', notNull: true, unique: true },
    expires_at: { type: 'timestamptz', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('email_verifications', 'user_id');
};

exports.down = (pgm) => {
  pgm.dropTable('email_verifications');
};
