import { CHOICES, COLORS, DEFAULT_LOOK, MOST, SIZES, type Dye, type Look, type Part, type Size } from '../../../../shared/puppet';
import type { View } from '../../puppet/workshop';

// The parts of the puppet editor: what can be chosen in each, and what its small pictures show

export interface EditorPart {
  name: string;
  view: View;
  part?: Part;
  sizes?: { size: Size; label: string; less: string; more: string }[];
  // With one row of colours the name of the part is enough
  dyes?: { dye: Dye; label: string }[];
}

export const EDITOR_PARTS: EditorPart[] = [
  {
    name: 'Body', view: 'full',
    sizes: [{ size: 'height', label: 'Height', less: 'Short', more: 'Tall' }, { size: 'width', label: 'Build', less: 'Slim', more: 'Round' }],
    dyes: [{ dye: 'skin', label: 'Skin' }],
  },
  { name: 'Head', view: 'head', part: 'head', sizes: [{ size: 'headSize', label: 'Size', less: 'Small', more: 'Big' }] },
  { name: 'Hair', view: 'top', part: 'hair', dyes: [{ dye: 'hairColor', label: 'Colour' }] },
  { name: 'Eyes', view: 'head', part: 'eyes', dyes: [{ dye: 'eyeColor', label: 'Colour' }] },
  { name: 'Eyebrows', view: 'head', part: 'brows' },
  { name: 'Nose', view: 'head', part: 'nose' },
  { name: 'Mouth', view: 'head', part: 'mouth' },
  { name: 'Beard', view: 'head', part: 'beard', dyes: [{ dye: 'hairColor', label: 'Colour, same as the hair' }] },
  { name: 'Glasses', view: 'head', part: 'glasses', dyes: [{ dye: 'glassesColor', label: 'Frames' }] },
  { name: 'Hat', view: 'top', part: 'hat', dyes: [{ dye: 'hatColor', label: 'Colour' }] },
  { name: 'Shirt', view: 'shirt', part: 'shirt', dyes: [{ dye: 'shirtColor', label: 'Colour' }, { dye: 'shirtColor2', label: 'Pattern' }] },
  { name: 'Trousers', view: 'legs', part: 'trousers', dyes: [{ dye: 'trouserColor', label: 'Colour' }, { dye: 'shoeColor', label: 'Shoes' }] },
  { name: 'Background', view: 'head', dyes: [{ dye: 'background', label: 'Colour' }] },
];

// Choices whose code name does not tell enough
const NAMES: Record<string, string> = {
  button: 'Buttons', soft: 'Thin', pom: 'Pom-pom', line: 'Straight', full: 'Full beard', cross: 'Stitched', one: 'Just one', side: 'Sideways',
  cinema: '3D', top: 'Top hat', cat: 'Cat-eye', patch: 'Eye patch',
};
export const nameOf = (choice: string) => NAMES[choice] ?? choice[0]!.toUpperCase() + choice.slice(1);

const any = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;

// A random puppet. Not everybody has a hat, a beard and glasses, and most are of an ordinary size.
export function surprise(): Look {
  const look: Look = { ...DEFAULT_LOOK };
  const set = <K extends keyof Look>(key: K, value: Look[K]) => { look[key] = value; };
  for (const part of Object.keys(CHOICES) as Part[]) set(part, any(CHOICES[part]));
  for (const dye of Object.keys(COLORS) as Dye[]) set(dye, any(COLORS[dye]));
  if (Math.random() < 0.55) look.hat = 'none';
  if (Math.random() < 0.55) look.beard = 'none';
  if (Math.random() < 0.5) look.glasses = 'none';
  // The pattern has to show
  if (look.shirtColor2 === look.shirtColor) look.shirtColor2 = look.shirtColor === '#F3EEDD' ? '#1B3C9C' : '#F3EEDD';
  for (const size of SIZES) look[size] = Math.round((Math.random() + Math.random() - 1) * (size === 'headSize' ? 3 : MOST));
  return look;
}
