import { Grumpkin, isIdentity, pointFromBytes, type KeyPair } from "stellar-confidential-token-sdk";

type Point = KeyPair["Y"];

function validPoint(read: () => Point): Point | null {
  try {
    const point = read();
    point.assertValidity();
    return isIdentity(point) ? null : point;
  } catch {
    return null;
  }
}

/** The Grumpkin point in `bytes`, or `null` when they are not a valid one. The token's SDK also accepts points that are not
on the curve, and multiplying one of those by a secret number can reveal parts of that number. */
export const curvePoint = (bytes: Uint8Array): Point | null =>
  validPoint(() => pointFromBytes(bytes));

export const SHORT_POINT_BYTES = 33;

/** `point` as one coordinate and the sign of the other, which takes half the space. */
export const shortPoint = (point: Point): Uint8Array => point.toBytes(true);

/** The point that {@link shortPoint} wrote as `bytes`, or `null` when they are not a valid one. */
export const fromShortPoint = (bytes: Uint8Array): Point | null =>
  bytes.length === SHORT_POINT_BYTES ? validPoint(() => Grumpkin.fromBytes(bytes)) : null;
