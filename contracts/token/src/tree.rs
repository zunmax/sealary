//! A list as a Merkle tree: one number, the root, stands for all of it, and a proof can show that something is in the list
//! without telling what. The leaves themselves are only in events. The hashes are the ones of `circuits/claim`.
use soroban_poseidon::Poseidon2Sponge;
use soroban_sdk::{contracttype, crypto::bn254::Bn254Fr, vec, Bytes, BytesN, Env, Vec, U256};

/// Levels of a tree, which holds up to 2^24 leaves; must equal `DEPTH` in `circuits/claim`.
pub const DEPTH: u32 = 24;

const NODE: u32 = 1005;

/// The hash of a part of the tree without leaves, by its level. A place without a leaf counts as zero.
const EMPTY: [[u8; 32]; DEPTH as usize] = [
    [0; 32],
    hex(b"1e8503bc35110198bbedd60b1c2689ce53494db39b7f78ebafa40b06046dc0ab"),
    hex(b"1e6b740a031d42985edbc7c007ca76cac8ebb86bf7948e855efe12fe0500d4cc"),
    hex(b"1ff378923761ebe5c5158530958a4399c06dcd83d20ee8f6731c8f0412b35d40"),
    hex(b"1c9a8684603f52e9853ec1de33190ceb286162831805267c913f482f5228c854"),
    hex(b"1551599e2ad9d04806beca3008bb2ef24929f1c0b8597dfacfee72ec4b50d66f"),
    hex(b"256158b746d8437146cbafca041cec2b79920d281a1ceb4ff7da544b2defae9d"),
    hex(b"095aee61c4d7f1650ee57453e3b49dd2886636f676fbd14b70fee13bcc0d8d1d"),
    hex(b"28442be191f7aeafe27acfe54c5fc6b033a6c3cc94dc005d1c5f79567ff5c109"),
    hex(b"002e60d29f5ca7290a2f9e3accafb0e4f3dd86a306585611a3d5162c27a96f7b"),
    hex(b"1f69fd442970a86447b91abe7ba6e134422b8c67543b484e911f3deda9e7cb30"),
    hex(b"1fe26305c858b08171aa26889ae70568cadcf09612e7cfc70068adf2ccafe2d4"),
    hex(b"1a50770e3e999f00eecb8fd54206e8033437373d98dd877480e3777f6d790921"),
    hex(b"06b15966b2582c9daad1f8c3eae1e8ea59b9231f1585d466e2157e78b2d8e270"),
    hex(b"17a622bb786d4ceefa75e98877f19867e564c4ce94cf783446303093f8ee86f6"),
    hex(b"1910bd3907e8d6acdc5959c0d7fc6b114850f1d700a76649b9c45e3b06b89733"),
    hex(b"2541535f36d34799adc6f2fe11ae32101859901a284a27d457dfa0dff4d0b2e5"),
    hex(b"289fd4fa74e4a0783450ec137dca7adda2c5010e955d1ac232485c6c19864372"),
    hex(b"19b805d3bf3455b97bd2c7b487d6e98ab9104063b52834a59c78774e27dd23b2"),
    hex(b"10f7adc1be1b2fb116eed2680ba9d1c13344f2de3d9a1354e8ff274a8bd45eba"),
    hex(b"05c643929a74fa730d9fb417cf8cb004e18451be7049ff73948f81bff79f6655"),
    hex(b"08e817c43e144823dfbff573964aae0b409a40abe4ac9ebf210118414f76704a"),
    hex(b"253a9023c6ed61f1321656207b3ddc448bc6f786e9e256ee54a7eab73a265f89"),
    hex(b"2b972c5eeb9804be26fda51db1a950ad00bef1a4434e37cb2698b460f7d153fc"),
];

const fn hex(text: &[u8; 64]) -> [u8; 32] {
    const fn digit(c: u8) -> u8 {
        if c <= b'9' { c - b'0' } else { c - b'a' + 10 }
    }
    let mut bytes = [0; 32];
    let mut i = 0;
    while i < 32 {
        bytes[i] = digit(text[2 * i]) * 16 + digit(text[2 * i + 1]);
        i += 1;
    }
    bytes
}

/// Computes Poseidon2 hashes. Making one is expensive, so a call uses the same one for all its hashes.
pub struct Hasher {
    e: Env,
    sponge: Poseidon2Sponge<4, Bn254Fr>,
}

impl Hasher {
    pub fn new(e: &Env) -> Self {
        Self { e: e.clone(), sponge: Poseidon2Sponge::new(e) }
    }

    /// The hash of `inputs` for the purpose `domain`. Every input must be a number of the field.
    pub fn hash(&mut self, domain: u32, inputs: &[U256]) -> U256 {
        let mut all = vec![&self.e, U256::from_u32(&self.e, domain)];
        all.extend(inputs.iter().cloned());
        self.sponge.compute_hash(&all)
    }

    fn node(&mut self, left: U256, right: U256) -> U256 {
        self.hash(NODE, &[left, right])
    }
}

/// What has to be known of a tree to add leaves to it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Tree {
    pub root: BytesN<32>,
    /// How many leaves were added, which is the index of the next one.
    pub count: u32,
    /// The last left node of each level. New leaves are hashed with it when they belong to its right.
    left: Vec<BytesN<32>>,
}

impl Tree {
    pub fn empty(e: &Env) -> Self {
        let top = BytesN::from_array(e, &EMPTY[DEPTH as usize - 1]);
        let root = Hasher::new(e).node(number(&top), number(&top));
        let left = Vec::from_iter(e, EMPTY.iter().map(|node| BytesN::from_array(e, node)));
        Self { root: bytes(&root), count: 0, left }
    }

    /// Whether `more` leaves still fit.
    pub fn has_room(&self, more: u32) -> bool {
        self.count + more <= 1 << DEPTH
    }

    /// Adds `leaves` at the end. There must be at least one, and room for all.
    pub fn add(&mut self, hasher: &mut Hasher, leaves: Vec<U256>) {
        let e = hasher.e.clone();
        let mut start = self.count;
        self.count += leaves.len();
        let mut nodes = leaves;
        for level in 0..DEPTH {
            if start % 2 == 1 {
                nodes.push_front(number(&self.left.get_unchecked(level)));
                start -= 1;
            }
            let last_left = (nodes.len() - 1) / 2 * 2;
            self.left.set(level, bytes(&nodes.get_unchecked(last_left)));
            if nodes.len() % 2 == 1 {
                nodes.push_back(empty(&e, level));
            }
            let mut parents = vec![&e];
            for pair in 0..nodes.len() / 2 {
                parents.push_back(hasher.node(nodes.get_unchecked(2 * pair), nodes.get_unchecked(2 * pair + 1)));
            }
            nodes = parents;
            start /= 2;
        }
        self.root = bytes(&nodes.get_unchecked(0));
    }

    /// Takes out the `leaf` at `index`, whose neighbours on the way to the root are `path`. Returns `false` and changes
    /// nothing when that leaf is not there.
    pub fn remove(&mut self, hasher: &mut Hasher, index: u32, leaf: U256, path: &Vec<BytesN<32>>) -> bool {
        if index >= self.count || path.len() != DEPTH {
            return false;
        }
        let e = hasher.e.clone();
        let mut left = self.left.clone();
        let (mut before, mut after) = (leaf, empty(&e, 0));
        for (level, neighbour) in path.iter().enumerate() {
            let level = level as u32;
            let neighbour = number(&neighbour);
            let place = index >> level;
            if place % 2 == 1 {
                before = hasher.node(neighbour.clone(), before);
                after = hasher.node(neighbour, after);
            } else {
                if place == ((self.count - 1) >> level) / 2 * 2 {
                    left.set(level, bytes(&after));
                }
                before = hasher.node(before, neighbour.clone());
                after = hasher.node(after, neighbour);
            }
        }
        if bytes(&before) != self.root {
            return false;
        }
        self.root = bytes(&after);
        self.left = left;
        true
    }
}

fn empty(e: &Env, level: u32) -> U256 {
    U256::from_be_bytes(e, &Bytes::from_array(e, &EMPTY[level as usize]))
}

pub fn number(bytes: &BytesN<32>) -> U256 {
    U256::from_be_bytes(bytes.env(), bytes.as_ref())
}

pub fn bytes(number: &U256) -> BytesN<32> {
    number.to_be_bytes().try_into().expect("a U256 has 32 bytes")
}
