// Recognising errors without the any type: an error in a catch block is always unknown

/** The Postgres error code (e.g. '23505' = unique constraint violated), if the error has one */
export function pgErrorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') return err.code;
  return undefined;
}

export const isUniqueViolation = (err: unknown) => pgErrorCode(err) === '23505';

/** The HTTP status code from an error (e.g. web-push returns a statusCode field) */
export function errorStatusCode(err: unknown): number | undefined {
  if (err && typeof err === 'object' && 'statusCode' in err && typeof err.statusCode === 'number') return err.statusCode;
  return undefined;
}
