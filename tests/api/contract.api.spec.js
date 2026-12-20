import { test, expect } from "@playwright/test";
import { validateContract, formatViolations } from "../../src/contract-validator.js";

/**
 * API contract tests — verify the response SHAPE the frontend depends on,
 * not just the status code. If the backend renames a field or changes a
 * type, these fail with every violation listed at once.
 */
const postContract = {
  type: "object",
  required: ["userId", "id", "title", "body"],
  properties: {
    userId: { type: "integer", minimum: 1 },
    id: { type: "integer", minimum: 1 },
    title: { type: "string", minLength: 1 },
    body: { type: "string", minLength: 1 },
  },
};

const userContract = {
  type: "object",
  required: ["id", "name", "email", "address", "company"],
  properties: {
    id: { type: "integer", minimum: 1 },
    name: { type: "string", minLength: 1 },
    email: { type: "string", pattern: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$" },
    address: {
      type: "object",
      required: ["street", "city", "zipcode", "geo"],
      properties: {
        street: { type: "string" },
        city: { type: "string" },
        zipcode: { type: "string" },
        geo: {
          type: "object",
          required: ["lat", "lng"],
          properties: { lat: { type: "string" }, lng: { type: "string" } },
        },
      },
    },
    company: {
      type: "object",
      required: ["name"],
      properties: { name: { type: "string" } },
    },
  },
};

test.describe("API contracts — jsonplaceholder.typicode.com", () => {
  test("GET /posts/1 satisfies the post contract", async ({ request }) => {
    const res = await request.get("/posts/1");
    expect(res.status()).toBe(200);
    const violations = validateContract(await res.json(), postContract);
    expect(violations, formatViolations(violations)).toEqual([]);
  });

  test("GET /posts every item satisfies the post contract", async ({ request }) => {
    const res = await request.get("/posts");
    expect(res.status()).toBe(200);
    const violations = validateContract(await res.json(), {
      type: "array",
      minItems: 1,
      items: postContract,
    });
    expect(violations, formatViolations(violations)).toEqual([]);
  });

  test("GET /users/1 satisfies the nested user contract", async ({ request }) => {
    const res = await request.get("/users/1");
    expect(res.status()).toBe(200);
    const violations = validateContract(await res.json(), userContract);
    expect(violations, formatViolations(violations)).toEqual([]);
  });
});
