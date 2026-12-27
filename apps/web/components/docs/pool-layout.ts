import { PEOPLE, type Company } from "./pool-story";

type Point = { x: number; y: number };
type Size = { w: number; h: number };
/** `x` and `y` are the top left corner. */
type Box = Point & Size;

/** Something on its way: where it starts, two corners that it passes, and where it stops. */
export type Route = [Point, Point, Point, Point];

/** Where everything in the picture of the pool is, in units of its canvas. */
export type PoolLayout = {
  width: number;
  height: number;
  /** The left end of the names above the companies and above the people, and the middle of the pool's name. */
  heads: { companies: Point; pool: Point; people: Point };
  /** The card of a company, and one row in it for each of its people. */
  companies: Record<Company, { card: Box; rows: Box[] }>;
  pool: Box;
  /** The middle of each place in the pool. */
  slots: Point[];
  /** The left end of the line that says how many salaries wait. */
  count: Point;
  /** The size of a locked salary. */
  salary: Size;
  relayer: Box;
  /** Everyone's own box, with the middle of their name and of their money in it. */
  people: { box: Box; name: Point; money: Point }[];
  wires: { pay: Record<Company, string>; prove: string; relay: string; receive: string };
  /** The way of the proof from the person to the relayer, and from there into the pool. */
  proof: { prove: Route; relay: Route };
  /** Where a salary leaves the pool, and where it reaches its person. */
  exit: [Point, Point];
};

const COMPANY_SIZE = 3;

function repeat<T>(count: number, at: (index: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => at(index));
}

/** Left to right, for a wide column of text. */
export const ACROSS: PoolLayout = {
  width: 720,
  height: 365,
  heads: { companies: { x: 0, y: 10 }, pool: { x: 360, y: 10 }, people: { x: 544, y: 10 } },
  companies: {
    A: {
      card: { x: 0.5, y: 28, w: 176, h: 160 },
      rows: repeat(COMPANY_SIZE, (i) => ({ x: 8.5, y: 68 + i * 38, w: 160, h: 34 })),
    },
    B: {
      card: { x: 0.5, y: 204, w: 176, h: 160 },
      rows: repeat(COMPANY_SIZE, (i) => ({ x: 8.5, y: 244 + i * 38, w: 160, h: 34 })),
    },
  },
  pool: { x: 252, y: 28, w: 216, h: 224 },
  slots: repeat(PEOPLE.length, (i) => ({ x: 310 + (i % 2) * 100, y: 64 + Math.floor(i / 2) * 50 })),
  count: { x: 268, y: 222 },
  salary: { w: 84, h: 36 },
  relayer: { x: 252, y: 308, w: 216, h: 56 },
  people: repeat(PEOPLE.length, (i) => {
    const y = 28 + i * 57.4;
    return {
      box: { x: 543.5, y, w: 176, h: 49 },
      name: { x: 584, y: y + 24.5 },
      money: { x: 670, y: y + 24.5 },
    };
  }),
  wires: {
    pay: { A: "M176.5 108H252", B: "M176.5 284H206Q214 284 214 276V198Q214 190 222 190H252" },
    prove: "M543.5 122H514Q506 122 506 130V328Q506 336 498 336H468",
    relay: "M410 308V252",
    receive: "M468 98H543.5",
  },
  proof: {
    prove: [
      { x: 580, y: 122 },
      { x: 506, y: 122 },
      { x: 506, y: 336 },
      { x: 410, y: 336 },
    ],
    relay: [
      { x: 410, y: 336 },
      { x: 410, y: 308 },
      { x: 410, y: 252 },
      { x: 410, y: 222 },
    ],
  },
  exit: [
    { x: 468, y: 98 },
    { x: 543.5, y: 98 },
  ],
};

/** Top to bottom, for a phone. */
export const DOWN: PoolLayout = {
  width: 304,
  height: 518,
  heads: { companies: { x: 0, y: 7 }, pool: { x: 152, y: 151 }, people: { x: 0, y: 384 } },
  companies: {
    A: {
      card: { x: 0.5, y: 18, w: 145, h: 116 },
      rows: repeat(COMPANY_SIZE, (i) => ({ x: 6.5, y: 48 + i * 27, w: 133, h: 25 })),
    },
    B: {
      card: { x: 158.5, y: 18, w: 145, h: 116 },
      rows: repeat(COMPANY_SIZE, (i) => ({ x: 164.5, y: 48 + i * 27, w: 133, h: 25 })),
    },
  },
  pool: { x: 0.5, y: 168, w: 303, h: 128 },
  slots: repeat(PEOPLE.length, (i) => ({ x: 53 + (i % 3) * 99, y: 197 + Math.floor(i / 3) * 38 })),
  count: { x: 14, y: 276 },
  salary: { w: 82, h: 30 },
  relayer: { x: 140, y: 324, w: 163.5, h: 44 },
  people: repeat(PEOPLE.length, (i) => {
    const x = 0.5 + (i % 3) * 104;
    const y = 396 + Math.floor(i / 3) * 63;
    return {
      box: { x, y, w: 95, h: 58 },
      name: { x: x + 47.5, y: y + 13 },
      money: { x: x + 47.5, y: y + 38 },
    };
  }),
  wires: {
    pay: { A: "M73 134V168", B: "M231 134V168" },
    prove: "M184 396V368",
    relay: "M261 324V296",
    receive: "M126 296V396",
  },
  proof: {
    prove: [
      { x: 184, y: 410 },
      { x: 184, y: 382 },
      { x: 261, y: 382 },
      { x: 261, y: 346 },
    ],
    relay: [
      { x: 261, y: 346 },
      { x: 261, y: 324 },
      { x: 261, y: 296 },
      { x: 261, y: 276 },
    ],
  },
  exit: [
    { x: 126, y: 296 },
    { x: 126, y: 396 },
  ],
};
