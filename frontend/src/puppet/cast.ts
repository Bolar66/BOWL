import { DEFAULT_LOOK, readLook, type Look } from '../../../shared/puppet';

// The puppet of a player: the one they have made, or one of these. Bots and those who have not made one yet always get the same.

const DARK = '#1E1614';
const CREAM = '#F3EEDD';
// The first ones are the bots, in the order of their names (backend/src/games/botNames.ts)
const CAST: Partial<Look>[] = [
  { eyes: 'googly', hair: 'mohawk', hairColor: '#D8432F', beard: 'moustache', glasses: 'round', glassesColor: '#F2A33A', nose: 'wide', shirt: 'stripes' },
  { head: 'round', height: -3, hair: 'braids', hairColor: '#C9502A', skin: '#F6D3BC', eyes: 'lashes', nose: 'small', shirt: 'heart' },
  { hat: 'bowl', hatColor: '#1B3C9C', hair: 'fringe', hairColor: '#E3B65B', eyes: 'googly', nose: 'bead', shirt: 'stripes' },
  { head: 'square', width: 4, hair: 'dreads', hairColor: '#43261A', skin: '#A66A41', eyes: 'googly', beard: 'full', mouth: 'laugh', shirt: 'checks', nose: 'wide' },
  { head: 'acorn', width: -3, hair: 'afro', hairColor: DARK, skin: '#8A5232', eyes: 'lashes', shirt: 'zigzag', mouth: 'laugh' },
  { head: 'tall', height: 3, hair: 'spikes', hairColor: '#7A4BB0', skin: '#6FB9D8', eyes: 'sleepy', shirt: 'hoodie', mouth: 'fangs', brows: 'quirk' },
  { head: 'wide', hair: 'pigtails', hairColor: '#43261A', skin: '#D99B6C', eyes: 'big', nose: 'small', glasses: 'cat', glassesColor: '#D9548C', shirt: 'dots' },
  { head: 'pear', width: 3, hair: 'none', skin: '#8FC7A6', eyes: 'one', nose: 'none', mouth: 'teeth', shirt: 'dungarees', brows: 'thick' },
  { height: 2, hair: 'parted', hairColor: '#B9B4AE', skin: '#FBE3D3', beard: 'curled', glasses: 'monocle', nose: 'long', shirt: 'suit', brows: 'thick' },
  { head: 'round', hair: 'curly', hairColor: '#D9548C', skin: '#EE8FB0', eyes: 'side', nose: 'clown', shirt: 'star' },
  { hat: 'beanie', hatColor: '#2E8B6A', hair: 'long', hairColor: '#9A5F34', skin: '#C98A5E', eyes: 'sly', mouth: 'smirk', shirt: 'snow' },
  { hair: 'bun', hairColor: '#F3E3B0', eyes: 'button', shirt: 'bowls' },
  { head: 'bendy', height: 1, hair: 'curl', hairColor: '#2E63B8', skin: '#F2A33A', eyes: 'odd', nose: 'carrot', mouth: 'laugh', shirt: 'rainbow' },
];
// The shirt and its pattern
const SHIRTS = [
  ['#C9F03A', '#1B3C9C'], [CREAM, '#D8432F'], ['#2E8B6A', '#1F4A3A'], ['#1B3C9C', CREAM], ['#F2A33A', '#D8432F'], ['#D9548C', '#4B2A73'], ['#4FB7D6', CREAM],
] as const;

const CREW: Look[] = CAST.map(look => ({ ...DEFAULT_LOOK, ...look }));

export function lookOf({ userId, puppet }: { userId: number; puppet?: string | null }): Look {
  if (puppet) return readLook(puppet);
  // The numbers of the bots are -1, -2, and so on
  const n = userId < 0 ? -1 - userId : userId;
  const [shirtColor, shirtColor2] = SHIRTS[n % SHIRTS.length]!;
  return { ...CREW[n % CREW.length]!, shirtColor, shirtColor2 };
}
