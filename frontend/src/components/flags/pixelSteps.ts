// The pixel grids of a pixelated flag from the coarsest to the sharpest: [columns, rows].
//
// The lines of a grid must not meet the edges of the stripes. Otherwise a striped flag is complete already on
// the coarsest grid: with 4 × 3 pixels every row was one whole stripe of the flag of Germany, and the picture
// got blurred only on the next grid. That is why no number of rows is divisible by 2, 3 or 5 (flags with two or
// three stripes, and Latvia with 2:1:2), and no number of columns by 2 or 3.
export const PIXEL_STEPS: readonly (readonly [cols: number, rows: number])[] = [
  [5, 7], [7, 7], [11, 7], [13, 11], [17, 13], [23, 17], [31, 23], [41, 31],
];
