// Virheiden tunnistus ilman any-tyyppiä: catch-lohkon virhe on aina unknown

/** Postgresin virhekoodi (esim. '23505' = yksikäsitteisyysehdon rikkominen), jos virheessä on sellainen */
export function pgErrorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') return err.code;
  return undefined;
}

export const isUniqueViolation = (err: unknown) => pgErrorCode(err) === '23505';

/** HTTP-tilakoodi virheestä (esim. web-push palauttaa statusCode-kentän) */
export function errorStatusCode(err: unknown): number | undefined {
  if (err && typeof err === 'object' && 'statusCode' in err && typeof err.statusCode === 'number') return err.statusCode;
  return undefined;
}
