// Production settings and the renamed seller routes.
// Run: MONGO_URL=mongodb://127.0.0.1:27018/baraka_test node -r ts-node/register --test test/runtime.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const url = process.env.MONGO_URL || "";
if (!/_test(\?|$)/.test(url) || url.includes("mongodb.net"))
  throw new Error("MONGO_URL must be a local database ending with _test");
process.env.SESSION_SECRET = "test-session-secret";
process.env.SECRET_TOKEN = "test-token-secret";
process.env.FRONTEND_URL = "https://baraka.best, https://www.baraka.best/";

import { productionProblems, corsOrigin, allowedOrigins, cookieSecurity } from "../src/libs/runtime";
const server = require("../src/app").default;
const MemberModel = require("../src/schema/Member.model").default;

const atlas = "mongodb+srv://user:pass@cluster0.abcde.mongodb.net/Baraka";
const full = { NODE_ENV: "production", MONGO_URL: atlas, SESSION_SECRET: "x", SECRET_TOKEN: "y" };

test("production: a complete Atlas setup has no problems", () => {
  assert.deepEqual(productionProblems(full), []);
});
test("production: missing secrets are reported", () => {
  const problems = productionProblems({ NODE_ENV: "production", MONGO_URL: atlas });
  assert.equal(problems.length, 2);
});
test("production: a local database is refused", () => {
  for (const local of ["mongodb://127.0.0.1:27017/Baraka", "mongodb://localhost/Baraka", "mongodb://user:p@mongo:27017/Baraka"])
    assert.equal(productionProblems({ ...full, MONGO_URL: local }).length, 1, local);
});
test("development is never blocked", () => {
  assert.deepEqual(productionProblems({ NODE_ENV: "development" }), []);
});

test("CORS: only the listed websites (trailing slash ignored), no Origin passes", () => {
  assert.deepEqual(allowedOrigins(), ["https://baraka.best", "https://www.baraka.best"]);
  const check = (origin?: string) => { let ok: boolean | undefined; corsOrigin(origin, (_e, allow) => (ok = allow)); return ok; };
  assert.equal(check("https://baraka.best"), true);
  assert.equal(check("https://www.baraka.best"), true);
  assert.equal(check("https://evil.example"), false);
  assert.equal(check(undefined), true);
});

test("cookies: secure only in production", () => {
  assert.deepEqual(cookieSecurity(), {});
  process.env.NODE_ENV = "production";
  assert.deepEqual(cookieSecurity(), { secure: true, sameSite: "lax" });
  process.env.NODE_ENV = "test";
});

let base = "";
before(async () => {
  await mongoose.connect(url);
  await mongoose.connection.db.dropDatabase();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
after(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  server.close();
  setTimeout(() => process.exit(), 500).unref();
});

test("/member/seller and the old /member/restaurant return the same seller", async () => {
  await MemberModel.collection.insertOne({
    memberType: "SELLER", memberStatus: "ACTIVE", memberNick: "shop", memberPhone: "1", memberPassword: "hash",
  });
  const [a, b] = await Promise.all(["/member/seller", "/member/restaurant"].map((p) => fetch(base + p).then(async (r) => [r.status, await r.json()] as const)));
  assert.equal(a[0], b[0]);
  assert.equal(a[1].memberNick, "shop");
  assert.deepEqual(a[1], b[1]);
});

test("a visitor who only browses gets no session cookie", async () => {
  const res = await fetch(base + "/product/all");
  assert.equal(res.headers.get("set-cookie"), null);
});

test("cross-site requests are not allowed to use cookies", async () => {
  const res = await fetch(base + "/product/all", { headers: { origin: "https://evil.example" } });
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  const ok = await fetch(base + "/product/all", { headers: { origin: "https://baraka.best" } });
  assert.equal(ok.headers.get("access-control-allow-origin"), "https://baraka.best");
});
