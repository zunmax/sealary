//! Proves "one salary in the list is mine, and nobody has claimed it yet" without telling which salary it is or whose.
//! `contracts/token` keeps both lists as Merkle trees and gives the public inputs.
use std::embedded_curve_ops::{EmbeddedCurvePoint, embedded_curve_add};
use stellar_confidential_lib::{H, poseidon_with_domain, scalar_mul};

/// Levels of both trees; must equal `DEPTH` in `contracts/token`.
global DEPTH: u32 = 24;

/// What each hash is for. The token library's own numbers are below 100.
global OWNER: Field = 1001;
global PERSON: Field = 1002;
global LOCK: Field = 1003;
global SALARY: Field = 1004;
global NODE: Field = 1005;
global SPENT: Field = 1006;

/// The root of the tree in which `leaf` is at the index that `bits` spells, lowest bit first.
fn root_of(leaf: Field, bits: [bool; DEPTH], path: [Field; DEPTH]) -> Field {
    let mut node = leaf;
    for i in 0..DEPTH {
        let (left, right) = if bits[i] { (path[i], node) } else { (node, path[i]) };
        node = poseidon_with_domain(NODE, [left, right]);
    }
    node
}

fn main(
    token: pub Field,
    people_root: pub Field,
    salaries_root: pub Field,
    // The same number for every claim of the same salary, so that the token refuses the second one.
    spent: pub Field,
    received_x: pub Field,
    received_y: pub Field,
    // A hash of where the salary goes. It is no part of any rule here, but a proof only holds for the one it was made with.
    context: pub Field,
    owner_secret: Field,
    // The Ed25519 key of the person's Stellar address, as two halves of 16 bytes.
    wallet: [Field; 2],
    person_bits: [bool; DEPTH],
    person_path: [Field; DEPTH],
    // The commitment to the salary, as it was paid.
    paid_x: Field,
    paid_y: Field,
    salt: Field,
    origin: Field,
    salary_bits: [bool; DEPTH],
    salary_path: [Field; DEPTH],
    // Changes the look of the commitment and not its amount.
    blinding: Field,
) {
    let owner = poseidon_with_domain(OWNER, [owner_secret]);
    let person = poseidon_with_domain(PERSON, [wallet[0], wallet[1], owner]);
    assert(root_of(person, person_bits, person_path) == people_root);

    let lock = poseidon_with_domain(LOCK, [wallet[0], wallet[1], salt]);
    let salary = poseidon_with_domain(SALARY, [paid_x, paid_y, lock, origin]);
    assert(root_of(salary, salary_bits, salary_path) == salaries_root);

    let mut index: Field = 0;
    for i in 0..DEPTH {
        index = index * 2 + (salary_bits[DEPTH - 1 - i] as Field);
    }
    assert(spent == poseidon_with_domain(SPENT, [owner_secret, token, index]));

    let paid = EmbeddedCurvePoint { x: paid_x, y: paid_y, is_infinite: false };
    let received = embedded_curve_add(paid, scalar_mul(blinding, H));
    assert(!received.is_infinite);
    assert(received.x == received_x);
    assert(received.y == received_y);

    let _ = context * context;
}
