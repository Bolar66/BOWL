export const NAME_MAX_LENGTH = 60;

// A letter from the game's own keyboard: a capital at the start of each word, as in the name of a country
export function typeKey(text: string, key: string): string {
  if (text.length >= NAME_MAX_LENGTH || (key === ' ' && (text === '' || text.endsWith(' ')))) return text;
  return text + (text === '' || /[\s-]$/.test(text) ? key.toUpperCase() : key.toLowerCase());
}
