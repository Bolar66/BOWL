import type { Colour, Sign } from '../../../shared/lastCard';

// The four colours of Last Card, each with the name that the players see and its own shape, and the pictures of the signs. The shapes are drawn in a box of 24.

export const GLAZE: Record<Colour, { name: string; light: string; mid: string; dark: string; shape: string }> = {
  tomato: { name: 'Red', light: '#EE4B36', mid: '#C93420', dark: '#A72613', shape: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z' },
  honey: { name: 'Yellow', light: '#F0A818', mid: '#CC860A', dark: '#A96C05', shape: 'M12 2.5 22.5 21h-21Z' },
  jade: { name: 'Green', light: '#12957A', mid: '#0B7560', dark: '#075A49', shape: 'M6 3.5h12A2.5 2.5 0 0 1 20.5 6v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5Z' },
  violet: { name: 'Purple', light: '#7450E8', mid: '#5A37C9', dark: '#4526A4', shape: 'M12 1.5c4 5.5 7 8.5 7 12.7a7 7 0 0 1-14 0C5 10 8 7 12 1.5Z' },
};
export const SIGN_ICONS: Partial<Record<Sign, string>> = {
  skip: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM6 18 18 6',
  reverse: 'M4 9h13l-4-4M20 15H7l4 4',
};
