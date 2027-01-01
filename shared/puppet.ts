// The puppet of a player: a hand puppet of felt and wool. Here is what it can look like, and how a look is saved.
//
// A look is saved as a code with one character for each part, for example '0555210211...'. The character is the place of
// the choice in its list. So the lists can only grow at the end: a choice that moves would change the saved puppets.

export const CHOICES = {
  head: ['oval', 'round', 'tall', 'wide', 'square', 'pear', 'acorn', 'bendy'],
  eyes: ['button', 'big', 'odd', 'bead', 'googly', 'side', 'crossed', 'lashes', 'sleepy', 'sly', 'happy', 'wink', 'cross', 'stars', 'hearts', 'one'],
  brows: ['none', 'soft', 'thick', 'raised', 'stern', 'worried', 'quirk', 'joined'],
  nose: ['none', 'pom', 'bead', 'small', 'wide', 'long', 'clown', 'carrot', 'snout', 'triangle', 'heart', 'whiskers'],
  mouth: ['smile', 'laugh', 'teeth', 'grin', 'fangs', 'ooh', 'shy', 'smirk', 'tongue', 'line', 'wavy', 'frown'],
  beard: ['none', 'moustache', 'curled', 'walrus', 'goatee', 'short', 'full', 'long'],
  hair: [
    'none', 'curl', 'short', 'parted', 'fringe', 'spikes', 'curly', 'afro', 'bob', 'long', 'dreads', 'ponytail', 'pigtails', 'braids', 'bun',
    'buns', 'mohawk',
  ],
  glasses: ['none', 'round', 'square', 'cat', 'aviator', 'shades', 'hearts', 'stars', 'cinema', 'goggles', 'monocle', 'patch'],
  hat: [
    'none', 'beanie', 'cap', 'beret', 'bowl', 'party', 'headphones', 'top', 'cowboy', 'crown', 'chef', 'wizard', 'propeller', 'bunny', 'bow',
    'flowers',
  ],
  shirt: [
    'bowls', 'stripes', 'plain', 'heart', 'checks', 'dungarees', 'dots', 'zigzag', 'star', 'diamonds', 'halves', 'rainbow', 'snow', 'football',
    'hoodie', 'suit',
  ],
  trousers: ['long', 'shorts', 'striped', 'flares', 'baggy', 'patches', 'skirt', 'tutu'],
} as const;

const HAIR = [
  '#1E1614', '#43261A', '#6B3B20', '#9A5F34', '#C9502A', '#E3B65B', '#F3E3B0', '#B9B4AE', '#F6F2E4', '#D8432F', '#D9548C', '#7A4BB0', '#2E63B8',
  '#4FB7D6', '#2E8B6A', '#C9F03A',
];
const CLOTH = [
  '#C9F03A', '#F3EEDD', '#FFD15C', '#F2A33A', '#D8432F', '#8C2438', '#F4A6BE', '#D9548C', '#8E5BD0', '#4B2A73', '#1B3C9C', '#4FB7D6', '#8ED9C4',
  '#2E8B6A', '#1F4A3A', '#A9744A', '#8D8A94', '#27272E', '#27407F',
];
export const COLORS = {
  skin: [
    '#FBE3D3', '#F6D3BC', '#EDB489', '#D99B6C', '#C98A5E', '#A66A41', '#8A5232', '#5A3423', '#8FC7A6', '#5E9E5A', '#6FB9D8', '#5C7FD0', '#9B7BD6',
    '#EE8FB0', '#F2A33A', '#C9C6CE',
  ],
  eyeColor: ['#2B211C', '#6B3B20', '#2F6B57', '#4FB7D6', '#2E63B8', '#7A4BB0', '#D9548C', '#B9332F', '#F2A33A', '#8D8A94'],
  hairColor: HAIR,
  glassesColor: CLOTH,
  hatColor: CLOTH,
  shirtColor: CLOTH,
  shirtColor2: CLOTH,
  trouserColor: CLOTH,
  shoeColor: CLOTH,
  // Behind the puppet in the profile picture
  background: [
    '#7C2F45', '#22418F', '#E9A23B', '#2E6B58', '#5B3F8C', '#C9F03A', '#EE8FB0', '#4FB7D6', '#D8432F', '#8ED9C4', '#F3EEDD', '#27272E',
  ],
} as const satisfies Record<string, readonly string[]>;

// How big: every one from -5 to 5, and 0 is the middle
export const SIZES = ['height', 'width', 'headSize'] as const;
export const MOST = 5;

export type Part = keyof typeof CHOICES;
export type Dye = keyof typeof COLORS;
export type Size = (typeof SIZES)[number];
export type Look = { [K in Part]: (typeof CHOICES)[K][number] } & Record<Dye, string> & Record<Size, number>;

const parts = Object.keys(CHOICES) as Part[];
const dyes = Object.keys(COLORS) as Dye[];

export const DEFAULT_LOOK: Look = {
  height: 0, width: 0, headSize: 0,
  head: 'oval', eyes: 'googly', brows: 'soft', nose: 'pom', mouth: 'smile', beard: 'none', hair: 'short', glasses: 'none', hat: 'none',
  shirt: 'bowls', trousers: 'long',
  skin: '#EDB489', eyeColor: '#2B211C', hairColor: '#6B3B20', glassesColor: '#1B3C9C', hatColor: '#F2A33A', shirtColor: '#C9F03A',
  shirtColor2: '#1B3C9C', trouserColor: '#27407F', shoeColor: '#F3EEDD', background: '#7C2F45',
};

const sign = (place: number) => Math.max(0, place).toString(36);

export function writeLook(look: Look): string {
  return [
    ...SIZES.map(size => look[size] + MOST),
    ...parts.map(part => (CHOICES[part] as readonly string[]).indexOf(look[part])),
    ...dyes.map(dye => (COLORS[dye] as readonly string[]).indexOf(look[dye])),
  ].map(sign).join('');
}

// How many choices there are at each character of the code
const MANY = [...SIZES.map(() => MOST * 2 + 1), ...parts.map(part => CHOICES[part].length), ...dyes.map(dye => COLORS[dye].length)];
export const LOOK_LENGTH = MANY.length;

// Is this a look that the editor can make? The server saves nothing else.
export function isLook(code: unknown): code is string {
  return typeof code === 'string' && code.length === LOOK_LENGTH && /^[0-9a-z]+$/.test(code)
    && MANY.every((many, i) => parseInt(code[i]!, 36) < many);
}

// A part that this version of the app does not know gets the look of the first puppet
export function readLook(code: string): Look {
  const look: Look = { ...DEFAULT_LOOK };
  const set = <K extends keyof Look>(key: K, value: Look[K] | undefined) => { if (value !== undefined) look[key] = value; };
  const place = (i: number) => (i < code.length ? parseInt(code[i]!, 36) : NaN);
  SIZES.forEach((size, i) => { const at = place(i); if (at <= MOST * 2) set(size, at - MOST); });
  parts.forEach((part, i) => set(part, CHOICES[part][place(SIZES.length + i)]));
  dyes.forEach((dye, i) => set(dye, COLORS[dye][place(SIZES.length + parts.length + i)]));
  return look;
}
