// "Aino", "Aino and Ville", "Aino, Matti and Ville"
export const listNames = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
