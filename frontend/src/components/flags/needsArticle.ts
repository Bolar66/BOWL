// In a sentence some names need "the": "Is this the flag of the Netherlands?"
const NEEDS_THE = /^(Netherlands|Philippines|Maldives|Bahamas|Seychelles|Comoros|Gambia|Isle of Man|United )|Republic| Islands$/;

export const needsArticle = (name: string) => NEEDS_THE.test(name);
