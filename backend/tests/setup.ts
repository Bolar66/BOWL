// Tests never use a real database or the values in backend/.env: the environment variables are set before any
// module of the app is loaded.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:1/test';
process.env.PORT = '0'; // a free random port
// An empty value (not delete): dotenv does not replace a variable that is already set, so .env does not turn
// push notifications on
process.env.VAPID_PUBLIC_KEY = '';
process.env.VAPID_PRIVATE_KEY = '';
