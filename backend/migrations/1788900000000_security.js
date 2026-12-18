exports.shorthands = undefined;

// Tietoturva: kirjautumistunnisteiden mitätöinti ja nimimerkkien yksikäsitteisyys.
exports.up = (pgm) => {
  // Kasvatetaan, kun salasana vaihdetaan tai palautetaan: vanhat tunnisteet lakkaavat toimimasta
  pgm.addColumns('users', {
    token_version: { type: 'integer', notNull: true, default: 0 },
  });
  // Sovellus tarkistaa nimimerkin kirjainkoosta riippumatta, mutta kaksi samanaikaista pyyntöä
  // ehtisi luoda nimet "Ville" ja "ville". Indeksi estää sen tietokannan tasolla.
  pgm.createIndex('users', 'LOWER(username)', { name: 'users_username_lower_unique', unique: true });
};

exports.down = (pgm) => {
  pgm.dropIndex('users', 'LOWER(username)', { name: 'users_username_lower_unique' });
  pgm.dropColumns('users', ['token_version']);
};
