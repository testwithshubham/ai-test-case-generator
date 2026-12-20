/**
 * Test data factory — realistic users / products / orders with seeded
 * randomness. Same seed = same data, so a failing test is reproducible
 * (unlike Math.random() data, which makes failures impossible to replay).
 */

const FIRST_NAMES = ["Aarav", "Priya", "Rahul", "Sneha", "Vikram", "Ananya", "Rohan", "Kavita", "Arjun", "Meera"];
const LAST_NAMES = ["Sharma", "Patel", "Kumar", "Singh", "Gupta", "Verma", "Yadav", "Mishra", "Chauhan", "Rao"];
const CITIES = ["Gurugram", "Delhi", "Noida", "Bengaluru", "Pune", "Hyderabad", "Mumbai", "Chennai"];
const PRODUCT_NAMES = ["Wireless Mouse", "Mechanical Keyboard", "USB-C Hub", "Laptop Stand", "Noise-Cancel Headphones", "Webcam HD", "Ergonomic Chair", "Monitor Light"];
const CATEGORIES = ["electronics", "accessories", "furniture", "audio"];

/** Deterministic PRNG (mulberry32). */
export function seededRandom(seed = 42) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

function intBetween(rand, min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

export function createUser(seed = 42) {
  const rand = seededRandom(seed);
  const firstName = pick(rand, FIRST_NAMES);
  const lastName = pick(rand, LAST_NAMES);
  const suffix = intBetween(rand, 100, 999);
  return {
    id: intBetween(rand, 1000, 9999),
    firstName,
    lastName,
    name: `${firstName} ${lastName}`,
    email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${suffix}@example.com`,
    phone: `+91${intBetween(rand, 7000000000, 9999999999)}`,
    city: pick(rand, CITIES),
    age: intBetween(rand, 21, 55),
  };
}

export function createUsers(count, seed = 42) {
  return Array.from({ length: count }, (_, i) => createUser(seed + i));
}

export function createProduct(seed = 42) {
  const rand = seededRandom(seed);
  return {
    id: intBetween(rand, 100, 999),
    name: pick(rand, PRODUCT_NAMES),
    category: pick(rand, CATEGORIES),
    price: intBetween(rand, 499, 14999),
    stock: intBetween(rand, 0, 200),
    rating: Number((3 + rand() * 2).toFixed(1)),
  };
}

export function createProducts(count, seed = 42) {
  return Array.from({ length: count }, (_, i) => createProduct(seed + i));
}

export function createOrder(seed = 42, user = createUser(seed)) {
  const rand = seededRandom(seed * 7 + 1);
  const items = createProducts(intBetween(rand, 1, 4), seed + 100).map((p) => ({
    productId: p.id,
    name: p.name,
    price: p.price,
    quantity: intBetween(rand, 1, 3),
  }));
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return {
    id: `ORD-${intBetween(rand, 10000, 99999)}`,
    userId: user.id,
    customer: user.name,
    city: user.city,
    items,
    total,
    status: pick(rand, ["placed", "shipped", "delivered"]),
  };
}
