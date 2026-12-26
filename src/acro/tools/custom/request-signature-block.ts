/** Where a signature block's fields go: one under the other, as wide as the
 *  block, with a little room between them */

const GAP = 6;
const WIDTH = 170;
/** No smaller than fields that can still be read and signed */
const LEAST_WIDTH = 90;
const LEAST = 0.65;

export interface Placed {
  x: number;
  y: number;
  width: number;
  height: number;
  /** How the page is turned, clockwise */
  turn: number;
}

export function blockRows(heights: number[]) {
  const total = heights.reduce((n, h) => n + h, GAP * (heights.length - 1));
  return {
    size: { width: WIDTH, height: total },
    least: { width: LEAST_WIDTH, height: total * LEAST },
    /** Each field's box on its page, for a block placed there (its size on
     *  the page; on a turned page the rows run as the page is read) */
    rows: (at: Placed): Omit<Placed, 'turn'>[] => {
      const side = at.turn === 90 || at.turn === 270;
      const width = side ? at.height : at.width;
      const scale = (side ? at.width : at.height) / total;
      let y = 0;
      return heights.map((h) => {
        const top = y * scale;
        const height = h * scale;
        y += h + GAP;
        switch (at.turn) {
          case 90:
            return { x: at.x + top, y: at.y, width: height, height: width };
          case 180:
            return {
              x: at.x,
              y: at.y + at.height - top - height,
              width,
              height,
            };
          case 270:
            return {
              x: at.x + at.width - top - height,
              y: at.y,
              width: height,
              height: width,
            };
          default:
            return { x: at.x, y: at.y + top, width, height };
        }
      });
    },
  };
}
