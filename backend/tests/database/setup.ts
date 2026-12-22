// The database must be named on purpose, so that these tests never run by accident against the database in backend/.env.
// They delete the accounts that they make. Never give them the production database.
const database = process.env.TEST_DATABASE_URL;
if (!database) throw new Error('Set TEST_DATABASE_URL to a database for testing');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = database;
process.env.PORT = '0'; // a free random port
process.env.APP_URL = 'https://bowl.example';
process.env.ALERT_EMAIL = 'maintainer@example.com';
// Empty values: dotenv does not replace a variable that is already set, so .env does not turn these on
process.env.VAPID_PUBLIC_KEY = '';
process.env.VAPID_PRIVATE_KEY = '';
