//! Checks UltraHonk proofs that hide their secret inputs, as bb.js 0.87 makes them with `keccakZK`. The crate
//! `ultrahonk_soroban_verifier` checks only the kind that does not hide them. The steps are those of Barretenberg v0.87.0,
//! `sol/src/honk/BaseZKHonkVerifier.sol`.

use core::array;

use soroban_sdk::{
    crypto::bn254::{Bn254Fr, Bn254G1Affine},
    Bytes, BytesN, Env, Vec, U256,
};
use ultrahonk_soroban_verifier::{
    ec::pairing_check,
    field::{batch_inverse, Fr},
    relations::accumulate_relation_evaluations,
    types::{
        G1Point, RelationParameters, VerificationKey, Wire, CONST_PROOF_SIZE_LOG_N as MAX_ROUNDS, NUMBER_OF_ALPHAS,
        NUMBER_OF_ENTITIES, NUMBER_UNSHIFTED, PAIRING_POINTS_SIZE,
    },
    utils::{load_vk_from_bytes, validate_public_inputs_canonical},
};

/// A proof has this many 32-byte words, whatever its circuit is.
const PROOF_WORDS: usize = 507;
const WORD: usize = 32;
/// A point is four words: the low 17 and high 15 bytes of x, and the same of y.
const POINT_WORDS: usize = 4;
const LOW_LIMB: usize = 17;

/// The points of one round's polynomial. A proof that does not hide has 8.
const ROUND_POINTS: usize = 9;
/// For each point `i`, the product of `i - j` over all other points `j`.
const ROUND_WEIGHTS: [i32; ROUND_POINTS] = [40320, -5040, 1440, -720, 576, -720, 1440, -5040, 40320];

/// The masks of the rounds are proven with polynomials over the 256th roots of one. This is a generator of them.
const SUBGROUP_SIZE: usize = 256;
const SUBGROUP_GENERATOR: [u8; WORD] = [
    0x07, 0xb0, 0xc5, 0x61, 0xa6, 0x14, 0x84, 0x04, 0xf0, 0x86, 0x20, 0x4a, 0x9f, 0x36, 0xff, 0xb0, 0x61, 0x79, 0x42,
    0x54, 0x67, 0x50, 0xf2, 0x30, 0xc8, 0x93, 0x61, 0x91, 0x74, 0xa5, 0x7a, 0x76,
];

/// From a shifted wire's index among the evaluations back to the index of the wire itself.
const SHIFT: usize = NUMBER_UNSHIFTED - Wire::Wl as usize;

/// What the first words of a proof are when it contains no other proof. One that differs would claim a second check, which
/// nothing here makes.
const NO_INNER_PROOF: [u128; PAIRING_POINTS_SIZE] = [
    0x42ab5d6d1986846cf,
    0xb75c020998797da78,
    0x5a107acb64952eca,
    0x31e97a575e9d,
    0xb5666547acf8bd5a4,
    0xc410db10a01750aeb,
    0xd722669117f9758a4,
    0x178cbf4206471,
    0xe91b8a11e7842c38,
    0x7fd51009034b3357f,
    0x9889939f81e9c7402,
    0xf94656a2ca48,
    0x6fb128b46c1ddb67f,
    0x93fe27776f50224bd,
    0x4a0c80c0da527a081,
    0x1b52c2020d746,
];

/// Whether `proof` shows, without telling anything else, that the circuit of `key` accepts `public_inputs`.
pub fn is_valid(e: &Env, key: &Bytes, public_inputs: &Bytes, proof: &Bytes) -> bool {
    check(e, key, public_inputs, proof).is_some()
}

/// `None` at the first check that fails.
fn check(e: &Env, key: &Bytes, public_inputs: &Bytes, proof: &Bytes) -> Option<()> {
    let key = load_vk_from_bytes(e, key).ok()?;
    let rounds = key.log_circuit_size as usize;
    let inputs = public_inputs.len() as usize / WORD;
    if proof.len() as usize != PROOF_WORDS * WORD
        || !public_inputs.len().is_multiple_of(WORD as u32)
        || key.public_inputs_size != (inputs + PAIRING_POINTS_SIZE) as u64
        || rounds < 2
    {
        return None;
    }
    validate_public_inputs_canonical(public_inputs).ok()?;

    let one = Fr::one(e);
    let mut proof = Reader::new(e, &key, public_inputs, proof);

    let inner: [Fr; PAIRING_POINTS_SIZE] = proof.numbers()?;
    if inner != NO_INNER_PROOF.map(|part| Fr(Bn254Fr::from_u256(U256::from_u128(e, part)))) {
        return None;
    }
    let [w1, w2, w3] = proof.points()?;
    let (eta, eta_two) = proof.challenges();
    let (eta_three, _) = proof.challenges();
    let [read_counts, read_tags, w4] = proof.points()?;
    let (beta, gamma) = proof.challenges();
    let [lookup_inverses, permutation] = proof.points()?;
    let mut alphas = Fr::zero_array::<NUMBER_OF_ALPHAS>(e);
    for pair in alphas.chunks_mut(2) {
        let (low, high) = proof.challenges();
        pair[0] = low;
        if let Some(second) = pair.get_mut(1) {
            *second = high;
        }
    }
    let gates: [Fr; MAX_ROUNDS] = array::from_fn(|_| proof.challenges().0);
    let public_inputs_delta = public_inputs_delta(e, &key, public_inputs, &inner, &beta, &gamma)?;
    let relation = RelationParameters { eta, eta_two, eta_three, beta, gamma, public_inputs_delta };

    // The rounds: each polynomial has to add up to what the one before it left, starting from the sum of the masks.
    let [masks] = proof.points()?;
    let [mask_sum] = proof.numbers()?;
    let mask_challenge = proof.challenges().0;
    let points: [Fr; ROUND_POINTS] = array::from_fn(|i| Fr::from_u64(e, i as u64));
    let weights = ROUND_WEIGHTS.map(|weight| signed(e, weight));
    let mut target = &mask_challenge * &mask_sum;
    let mut gate = one.clone();
    let mut u = Fr::zero_array::<MAX_ROUNDS>(e);
    for round in 0..MAX_ROUNDS {
        let values: [Fr; ROUND_POINTS] = proof.numbers()?;
        u[round] = proof.challenges().0;
        // A proof always has the most rounds there can be. Those that its circuit does not need are only hashed.
        if round >= rounds {
            continue;
        }
        if &values[0] + &values[1] != target {
            return None;
        }
        target = value_at(e, &values, &points, &weights, &u[round])?;
        gate = gate * (&one + &u[round] * (&gates[round] - &one));
    }

    let evaluations: [Fr; NUMBER_OF_ENTITIES] = proof.numbers()?;
    let [mask_evaluation] = proof.numbers()?;
    // The last rows hold random numbers that hide the others, so the relations do not have to hold there.
    let last_rows = u[2..rounds].iter().fold(one.clone(), |product, u| product * u);
    let sum = accumulate_relation_evaluations(e, &evaluations, &relation, &alphas, gate);
    if sum * (&one - &last_rows) + &mask_evaluation * &mask_challenge != target {
        return None;
    }

    // The openings: all commitments together have to open to the values above.
    let [running_sum, quotient, hiding] = proof.points()?;
    let [hiding_evaluation] = proof.numbers()?;
    let rho = proof.challenges().0;
    let folds: [Bn254G1Affine; MAX_ROUNDS - 1] = proof.points()?;
    let r = proof.challenges().0;
    let fold_evaluations: [Fr; MAX_ROUNDS] = proof.numbers()?;
    if fold_evaluations[rounds..].iter().any(|evaluation| !evaluation.is_zero()) {
        return None;
    }
    let mask_openings: [Fr; 4] = proof.numbers()?;
    let nu = proof.challenges().0;
    let [batched] = proof.points()?;
    let z = proof.challenges().0;
    let [opening] = proof.points()?;

    let generator = Fr::from_array(e, &SUBGROUP_GENERATOR);
    masks_are_consistent(e, &generator, &mask_openings, &mask_evaluation, &r, &u)?;

    // r, r^2, r^4 and so on.
    let mut powers = Fr::zero_array::<MAX_ROUNDS>(e);
    powers[0] = r.clone();
    for i in 1..rounds {
        powers[i] = &powers[i - 1] * &powers[i - 1];
    }
    const DIVISORS: usize = 3 * MAX_ROUNDS + 2;
    let mut divisors = array::from_fn::<Fr, DIVISORS, _>(|_| one.clone());
    let (minus, rest) = divisors.split_at_mut(MAX_ROUNDS);
    let (plus, rest) = rest.split_at_mut(MAX_ROUNDS);
    let (fold, rest) = rest.split_at_mut(MAX_ROUNDS);
    for i in 0..rounds {
        minus[i] = &z - &powers[i];
        plus[i] = &z + &powers[i];
        fold[i] = &powers[i] * (&one - &u[i]) + &u[i];
    }
    rest[0] = r.clone();
    rest[1] = &z - &generator * &r;
    let mut inverses = Fr::zero_array::<DIVISORS>(e);
    batch_inverse(&divisors, &mut inverses).ok()?;
    let (minus, rest) = inverses.split_at(MAX_ROUNDS);
    let (plus, rest) = rest.split_at(MAX_ROUNDS);
    let (fold, rest) = rest.split_at(MAX_ROUNDS);

    let unshifted = -(&minus[0] + &nu * &plus[0]);
    let shifted = -(&rest[0] * (&minus[0] - &nu * &plus[0]));
    let mut scalars = Fr::zero_array::<NUMBER_UNSHIFTED>(e);
    let mut evaluation = hiding_evaluation;
    let mut power = rho.clone();
    for (i, value) in evaluations.iter().enumerate() {
        evaluation = evaluation + value * &power;
        if i < NUMBER_UNSHIFTED {
            scalars[i] = &unshifted * &power;
        } else {
            // A shifted wire has the commitment of the wire itself.
            scalars[i - SHIFT] = &scalars[i - SHIFT] + &shifted * &power;
        }
        power = power * &rho;
    }

    let mut sum = Sum::new(e);
    sum.add(&batched, one.clone());
    sum.add(&hiding, unshifted);
    let wires = [w1, w2, w3, w4, permutation, lookup_inverses, read_counts, read_tags];
    let commitments = fixed_commitments(&key).into_iter().map(G1Point::as_bn254).chain(wires.iter());
    for (commitment, scalar) in commitments.zip(scalars) {
        sum.add(commitment, scalar);
    }

    // What each fold opens to at r^(2^i), from the last one to the first.
    let two = Fr::from_u64(e, 2);
    let mut positive = Fr::zero_array::<MAX_ROUNDS>(e);
    for i in (0..rounds).rev() {
        let line = &powers[i] * (&one - &u[i]) - &u[i];
        evaluation = (&powers[i] * &evaluation * &two - &fold_evaluations[i] * line) * &fold[i];
        positive[i] = evaluation.clone();
    }
    let mut constant = &positive[0] * &minus[0] + &fold_evaluations[0] * &nu * &plus[0];
    let nu_squared = &nu * &nu;
    let mut power = nu_squared.clone();
    for i in 1..MAX_ROUNDS {
        if i < rounds {
            let at_positive = &power * &minus[i];
            let at_negative = &power * &nu * &plus[i];
            constant = constant + &at_positive * &positive[i] + &at_negative * &fold_evaluations[i];
            sum.add(&folds[i - 1], -(at_positive + at_negative));
        }
        power = power * &nu_squared;
    }

    // The masks open at r, and the running sum of them also one step further.
    power = power * &nu_squared;
    let mut openings = Fr::zero_array::<4>(e);
    for (i, value) in mask_openings.iter().enumerate() {
        openings[i] = &power * if i == 1 { &rest[1] } else { &minus[0] };
        constant = constant + &openings[i] * value;
        power = power * &nu;
    }
    sum.add(&masks, -&openings[0]);
    sum.add(&running_sum, -(&openings[1] + &openings[2]));
    sum.add(&quotient, -&openings[3]);
    sum.add(G1Point::generator(e).as_bn254(), constant);
    sum.add(&opening, z);
    pairing_check(e, &sum.total(), &-opening).then_some(())
}

/// The key's commitments in the order of the evaluations.
fn fixed_commitments(key: &VerificationKey) -> [&G1Point; 27] {
    [
        &key.qm,
        &key.qc,
        &key.ql,
        &key.qr,
        &key.qo,
        &key.q4,
        &key.q_lookup,
        &key.q_arith,
        &key.q_delta_range,
        &key.q_elliptic,
        &key.q_aux,
        &key.q_poseidon2_external,
        &key.q_poseidon2_internal,
        &key.s1,
        &key.s2,
        &key.s3,
        &key.s4,
        &key.id1,
        &key.id2,
        &key.id3,
        &key.id4,
        &key.t1,
        &key.t2,
        &key.t3,
        &key.t4,
        &key.lagrange_first,
        &key.lagrange_last,
    ]
}

/// Reads a proof from its start to its end. Each challenge is the hash of the challenge before it and of all that was read
/// since, so nothing in a proof can be chosen after a challenge it has to answer.
struct Reader<'a> {
    e: &'a Env,
    proof: &'a Bytes,
    at: u32,
    unhashed_from: u32,
    /// What the next hash starts with: the last challenge, and at first the circuit's sizes and public inputs.
    before: Bytes,
}

impl<'a> Reader<'a> {
    fn new(e: &'a Env, key: &VerificationKey, public_inputs: &Bytes, proof: &'a Bytes) -> Self {
        let mut before = Bytes::new(e);
        for size in [key.circuit_size, key.public_inputs_size, key.pub_inputs_offset] {
            before.extend_from_array(&Fr::from_u64(e, size).to_bytes());
        }
        before.append(public_inputs);
        Self { e, proof, at: 0, unhashed_from: 0, before }
    }

    /// The next `N` words. The length of the whole proof was checked, and every caller together reads exactly that.
    fn words<const N: usize>(&mut self) -> [[u8; WORD]; N] {
        array::from_fn(|_| {
            let mut word = [0; WORD];
            self.proof.slice(self.at..self.at + WORD as u32).copy_into_slice(&mut word);
            self.at += WORD as u32;
            word
        })
    }

    /// The next `N` numbers; `None` when one is not written in the only way it can be.
    fn numbers<const N: usize>(&mut self) -> Option<[Fr; N]> {
        let mut numbers = Fr::zero_array::<N>(self.e);
        for number in &mut numbers {
            let [word] = self.words::<1>();
            *number = Fr::from_array(self.e, &word);
            if number.to_bytes() != word {
                return None;
            }
        }
        Some(numbers)
    }

    /// The next `N` points; `None` when one is not on the curve, is zero, or is not written in the only way it can be.
    fn points<const N: usize>(&mut self) -> Option<[Bn254G1Affine; N]> {
        let mut points = array::from_fn(|_| G1Point::generator(self.e).0);
        for point in &mut points {
            let [x_low, x_high, y_low, y_high] = self.words::<POINT_WORDS>();
            let (x, y) = (coordinate(&x_low, &x_high)?, coordinate(&y_low, &y_high)?);
            if G1Point::encodes_infinity(&x, &y) {
                return None;
            }
            *point = G1Point::try_from_xy(self.e, &x, &y).ok()?.0;
        }
        Some(points)
    }

    /// The lower and the upper half of the next hash.
    fn challenges(&mut self) -> (Fr, Fr) {
        let mut hashed = self.before.clone();
        hashed.append(&self.proof.slice(self.unhashed_from..self.at));
        self.unhashed_from = self.at;
        let hash = Fr(Bn254Fr::from_bytes(self.e.crypto().keccak256(&hashed).to_bytes())).to_bytes();
        self.before = Bytes::from_array(self.e, &hash);
        let half = |bytes: &[u8]| {
            let mut word = [0; WORD];
            word[WORD / 2..].copy_from_slice(bytes);
            Fr::from_array(self.e, &word)
        };
        (half(&hash[WORD / 2..]), half(&hash[..WORD / 2]))
    }
}

/// A coordinate from its two halves; `None` when they have bits outside their part.
fn coordinate(low: &[u8; WORD], high: &[u8; WORD]) -> Option<[u8; WORD]> {
    const HIGH_LIMB: usize = WORD - LOW_LIMB;
    if low[..HIGH_LIMB].iter().chain(&high[..LOW_LIMB]).any(|&byte| byte != 0) {
        return None;
    }
    let mut coordinate = [0; WORD];
    coordinate[..HIGH_LIMB].copy_from_slice(&high[LOW_LIMB..]);
    coordinate[HIGH_LIMB..].copy_from_slice(&low[HIGH_LIMB..]);
    Some(coordinate)
}

/// Points times numbers, added up by the host in one call.
struct Sum {
    points: Vec<Bn254G1Affine>,
    scalars: Vec<Bn254Fr>,
}

impl Sum {
    fn new(e: &Env) -> Self {
        Self { points: Vec::new(e), scalars: Vec::new(e) }
    }

    fn add(&mut self, point: &Bn254G1Affine, scalar: Fr) {
        self.points.push_back(point.clone());
        self.scalars.push_back(scalar.0);
    }

    fn total(self) -> Bn254G1Affine {
        self.points.env().crypto().bn254().g1_msm(self.points, self.scalars)
    }
}

fn signed(e: &Env, number: i32) -> Fr {
    let size = Fr::from_u64(e, number.unsigned_abs().into());
    if number < 0 {
        -size
    } else {
        size
    }
}

/// How the public inputs change the permutation check, which connects them to the circuit's wires.
fn public_inputs_delta(
    e: &Env,
    key: &VerificationKey,
    public_inputs: &Bytes,
    inner: &[Fr; PAIRING_POINTS_SIZE],
    beta: &Fr,
    gamma: &Fr,
) -> Option<Fr> {
    let (mut numerator, mut denominator) = (Fr::one(e), Fr::one(e));
    let mut above = gamma + beta * Fr::from_u64(e, key.circuit_size + key.pub_inputs_offset);
    let mut below = gamma - beta * Fr::from_u64(e, key.pub_inputs_offset + 1);
    let mut include = |input: &Fr| {
        numerator = &numerator * (&above + input);
        denominator = &denominator * (&below + input);
        above = &above + beta;
        below = &below - beta;
    };
    for start in (0..public_inputs.len()).step_by(WORD) {
        let word: BytesN<WORD> = public_inputs.slice(start..start + WORD as u32).try_into().expect("one word");
        include(&Fr(Bn254Fr::from_bytes(word)));
    }
    inner.iter().for_each(include);
    (!denominator.is_zero()).then(|| numerator * denominator.inverse())
}

/// The value at `u` of the polynomial that has `values` at `points`. `None` when `u` is one of those, which no honest prover
/// meets.
fn value_at(
    e: &Env,
    values: &[Fr; ROUND_POINTS],
    points: &[Fr; ROUND_POINTS],
    weights: &[Fr; ROUND_POINTS],
    u: &Fr,
) -> Option<Fr> {
    let mut product = Fr::one(e);
    let divisors: [Fr; ROUND_POINTS] = array::from_fn(|i| {
        let distance = u - &points[i];
        product = &product * &distance;
        distance * &weights[i]
    });
    let mut inverses = Fr::zero_array::<ROUND_POINTS>(e);
    batch_inverse(&divisors, &mut inverses).ok()?;
    let sum = values.iter().zip(&inverses).fold(Fr::zero(e), |sum, (value, inverse)| sum + value * inverse);
    Some(product * sum)
}

/// Whether the openings of the masks at `r` fit to `evaluation`, the value of all masks together at the rounds' challenges.
fn masks_are_consistent(
    e: &Env,
    generator: &Fr,
    [masks, next_sum, sum, quotient]: &[Fr; 4],
    evaluation: &Fr,
    r: &Fr,
    u: &[Fr; MAX_ROUNDS],
) -> Option<()> {
    let one = Fr::one(e);
    let vanishing = r.pow(SUBGROUP_SIZE as u64) - &one;
    let size = Fr::from_u64(e, SUBGROUP_SIZE as u64);
    let mut constants = Fr::zero_array::<2>(e);
    batch_inverse(&[generator.clone(), size], &mut constants).ok()?;
    let [step_back, size_inverse] = constants;

    // Zero here means that `r` is one of the roots, which no honest prover meets.
    let mut root = one.clone();
    let divisors: [Fr; SUBGROUP_SIZE] = array::from_fn(|_| {
        let divisor = &root * r - &one;
        root = &root * &step_back;
        divisor
    });
    let mut inverses = Fr::zero_array::<SUBGROUP_SIZE>(e);
    batch_inverse(&divisors, &mut inverses).ok()?;

    // The first root stands for 1, and then nine for each round, for the powers of its challenge.
    let mut challenge = inverses[0].clone();
    for (powers, u) in inverses[1..].chunks(ROUND_POINTS).zip(u) {
        let mut power = one.clone();
        for inverse in powers {
            challenge = challenge + inverse * &power;
            power = power * u;
        }
    }
    let scale = &vanishing * &size_inverse;
    let first = &inverses[0] * &scale;
    let last = &inverses[SUBGROUP_SIZE - 1] * &scale;
    let step = next_sum - sum - masks * &(challenge * &scale);
    let total = first * sum + (r - &step_back) * step + last * (sum - evaluation) - vanishing * quotient;
    total.is_zero().then_some(())
}
