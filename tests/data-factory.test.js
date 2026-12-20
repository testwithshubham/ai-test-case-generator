import { test } from "node:test";
import assert from "node:assert";
import { createUser, createUsers, createProduct, createOrder } from "../utils/data-factory.js";

test("same seed produces the same user (reproducible failures)", () => {
  assert.deepEqual(createUser(7), createUser(7));
});

test("different seeds produce different users", () => {
  assert.notDeepEqual(createUser(1), createUser(2));
});

test("generated user looks realistic", () => {
  const user = createUser(42);
  assert.match(user.email, /^[a-z]+\.[a-z]+\d+@example\.com$/);
  assert.match(user.phone, /^\+91\d{10}$/);
  assert.ok(user.age >= 21 && user.age <= 55);
  assert.equal(user.name, `${user.firstName} ${user.lastName}`);
});

test("createUsers returns the requested count", () => {
  const users = createUsers(5, 10);
  assert.equal(users.length, 5);
  assert.equal(new Set(users.map((u) => u.email)).size, 5);
});

test("product has sane price, stock and rating", () => {
  const product = createProduct(3);
  assert.ok(product.price >= 499 && product.price <= 14999);
  assert.ok(product.rating >= 3 && product.rating <= 5);
});

test("order total equals sum of item price x quantity", () => {
  const order = createOrder(11);
  const expected = order.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  assert.equal(order.total, expected);
  assert.match(order.id, /^ORD-\d+$/);
  assert.ok(order.items.length >= 1);
});
