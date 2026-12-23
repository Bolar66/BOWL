// The driver treats sslmode=require, prefer and verify-ca as verify-full today (encrypted, and the certificate and the name
// of the server are checked), but its next major version will check less. The strict mode is therefore set here, whatever the
// connection string says. A database without TLS (sslmode missing or disable, e.g. in CI) is left as it is.
export function strictTls(connectionString: string | undefined): string | undefined {
  return connectionString?.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/, '$1verify-full');
}
