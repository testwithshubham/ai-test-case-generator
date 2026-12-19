import { test, expect } from "@playwright/test";
import { apiData } from "../../utils/test-data.js";

/**
 * API tests against the public JSONPlaceholder API,
 * using Playwright's request context (no browser needed).
 */
test.describe("Posts API — jsonplaceholder.typicode.com", () => {
  test("GET /posts returns a list of posts", async ({ request }) => {
    const res = await request.get("/posts");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBeTruthy();
    expect(body.length).toBeGreaterThan(0);
    expect(body[0]).toHaveProperty("title");
  });

  test("GET /posts/1 returns a single post", async ({ request }) => {
    const res = await request.get("/posts/1");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.id).toBe(1);
    expect(body.userId).toBeDefined();
  });

  test("POST /posts creates a post", async ({ request }) => {
    const res = await request.post("/posts", { data: apiData.newPost });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.title).toBe(apiData.newPost.title);
    expect(body.id).toBeDefined();
  });

  test("GET unknown post returns 404", async ({ request }) => {
    const res = await request.get("/posts/99999");
    expect(res.status()).toBe(404);
  });
});
