import { concatBytes } from "../crypto/encryption";

/** Tags of ACIR, the list of constraints that Noir compiles a circuit to, as version 1.0.0-beta.11 writes it: numbers are
little-endian, and a list starts with its length in 8 bytes. */
const ASSERT_ZERO = 0;
const BLACK_BOX = 1;
const UNCONSTRAINED_CALL = 4;
const RANGE = 3;
const CURVE_MULTIPLY = 8;

/** Reads ACIR from start to end and notes where each witness number is. */
class AcirReader {
  at = 0;
  witnesses: number[] = [];
  private readonly view: DataView;

  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  u8(): number {
    this.at += 1;
    return this.view.getUint8(this.at - 1);
  }

  u32(): number {
    this.at += 4;
    return this.view.getUint32(this.at - 4, true);
  }

  u64(): number {
    this.at += 8;
    return Number(this.view.getBigUint64(this.at - 8, true));
  }

  witness(): number {
    this.witnesses.push(this.at);
    return this.u32();
  }

  field(): void {
    const length = this.u64();
    this.at += length;
  }

  list<T>(read: () => T): T[] {
    return Array.from({ length: this.u64() }, read);
  }

  expression(): void {
    this.list(() => {
      this.field();
      this.witness();
      this.witness();
    });
    this.list(() => {
      this.field();
      this.witness();
    });
    this.field();
  }

  private input(): void {
    if (this.u32() === 0) this.field();
    else this.witness();
    this.u32();
  }

  private blackBox(): void {
    const kind = this.u32();
    if (kind === RANGE) {
      this.input();
      return;
    }
    this.list(() => this.input());
    if (kind === CURVE_MULTIPLY) {
      this.list(() => this.input());
      for (let i = 0; i < 3; i++) this.witness();
      return;
    }
    this.list(() => this.witness());
    this.u32();
  }

  private unconstrainedCall(): void {
    this.u32();
    this.list(() => (this.u32() === 0 ? this.expression() : this.list(() => this.expression())));
    this.list(() => (this.u32() === 0 ? this.witness() : this.list(() => this.witness())));
    if (this.u8() === 1) this.expression();
  }

  /** Reads one constraint and returns its tag. */
  opcode(): number {
    const tag = this.u32();
    if (tag === ASSERT_ZERO) this.expression();
    else if (tag === BLACK_BOX) this.blackBox();
    else if (tag === UNCONSTRAINED_CALL) this.unconstrainedCall();
    else throw new Error("This circuit has a constraint that cannot be joined.");
    return tag;
  }
}

/** One circuit's constraints, ready to be repeated. */
type Constraints = {
  /** How many witness numbers it uses, so copy `i` starts at `i` times this. */
  stride: number;
  count: number;
  bytes: Uint8Array;
  /** Where the witness numbers are in `bytes`. */
  witnesses: number[];
  /** Tells the proving backend how wide an expression may be. */
  width: Uint8Array;
  privateInputs: number[];
  publicInputs: number[];
};

const u32 = (value: number): Uint8Array => {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return out;
};

const u64 = (value: number): Uint8Array => {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, BigInt(value), true);
  return out;
};

async function through(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const piped = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

/** Leaves out the calls that only compute hints for solving a circuit, since they constrain nothing. */
function constraintsOf(acir: Uint8Array): Constraints {
  const reader = new AcirReader(acir);
  if (reader.u64() !== 1) throw new Error("Only a circuit with one function can be joined.");
  const stride = reader.u32() + 1;
  const parts: Uint8Array[] = [];
  const witnesses: number[] = [];
  let length = 0;
  for (let left = reader.u64(); left > 0; left--) {
    const start = reader.at;
    reader.witnesses = [];
    if (reader.opcode() === UNCONSTRAINED_CALL) continue;
    for (const at of reader.witnesses) witnesses.push(at - start + length);
    parts.push(acir.slice(start, reader.at));
    length += reader.at - start;
  }
  const widthStart = reader.at;
  if (reader.u32() === 1) reader.u64();
  const width = acir.slice(widthStart, reader.at);
  const privateInputs = reader.list(() => reader.u32());
  const publicInputs = reader.list(() => reader.u32());
  if (reader.u64() !== 0) throw new Error("A circuit that returns a value cannot be joined.");
  return {
    stride,
    count: parts.length,
    bytes: concatBytes(...parts),
    witnesses,
    width,
    privateInputs,
    publicInputs,
  };
}

/** Repeats one Noir circuit, so that a single proof covers several uses of it. Copy `i` has the constraints and public
inputs of the original with its witness numbers moved up by `i` strides, and the copies share nothing. */
export class JoinedCircuit {
  private constructor(private readonly constraints: Constraints) {}

  /** `bytecode` is that of the compiled circuit: gzip in base64. */
  static async from(bytecode: string): Promise<JoinedCircuit> {
    const zipped = Uint8Array.from(atob(bytecode), (char) => char.charCodeAt(0));
    return new JoinedCircuit(constraintsOf(await through(zipped, new DecompressionStream("gzip"))));
  }

  private copy(index: number): Uint8Array {
    const { bytes, witnesses, stride } = this.constraints;
    const moved = bytes.slice();
    const view = new DataView(moved.buffer);
    for (const at of witnesses) view.setUint32(at, view.getUint32(at, true) + index * stride, true);
    return moved;
  }

  /** The bytecode of `count` copies. */
  async bytecode(count: number): Promise<string> {
    const { stride, count: constraints, width, privateInputs, publicInputs } = this.constraints;
    const copies = Array.from({ length: count }, (_, index) => index);
    const inputs = (witnesses: number[]) => [
      u64(count * witnesses.length),
      ...copies.flatMap((index) => witnesses.map((witness) => u32(witness + index * stride))),
    ];
    const none = u64(0);
    const acir = concatBytes(
      u64(1),
      u32(count * stride - 1),
      u64(count * constraints),
      ...copies.map((index) => this.copy(index)),
      width,
      ...inputs(privateInputs),
      ...inputs(publicInputs),
      /** No return values, no messages for failed constraints, and no code for hints. */
      none,
      none,
      none,
    );
    const zipped = await through(acir, new CompressionStream("gzip"));
    let binary = "";
    for (const byte of zipped) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  /** The solved witnesses of each copy, in order, as those of the joined circuit. */
  witness(solved: Map<number, string>[]): Map<number, string> {
    const joined = new Map<number, string>();
    for (const [index, witnesses] of solved.entries())
      for (const [witness, value] of witnesses)
        joined.set(witness + index * this.constraints.stride, value);
    return joined;
  }
}
