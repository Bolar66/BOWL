// The three round markers that go around the table: who deals, and who pays the small and the big blind. The picture (chips.ts)
// and the page draw the same ones.
export const MARKERS = ['dealer', 'small', 'big'] as const;
export type Marker = (typeof MARKERS)[number];
export const PUCKS: Record<Marker, { letters: string; light: string; color: string; dark: string; ink: string }> = {
  dealer: { letters: 'D', light: '#FFFFFF', color: '#F4F1E6', dark: '#D9D3C2', ink: '#1B3C9C' },
  small: { letters: 'SB', light: '#B9F7EA', color: '#5FDCC8', dark: '#2FA897', ink: '#07312F' },
  big: { letters: 'BB', light: '#FFD9A0', color: '#FFAE45', dark: '#D9791A', ink: '#3A1C02' },
};
