// Run: MONGO_URL=mongodb://127.0.0.1:27099/baraka_test npm test
// Uses a throw-away database (name must end with _test). It is dropped.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const url = process.env.MONGO_URL || "";
if (!/_test(\?|$)/.test(url) || url.includes("mongodb.net"))
  throw new Error("MONGO_URL must be a local database ending with _test");
process.env.SESSION_SECRET = "test-session-secret";
process.env.SECRET_TOKEN = "test-token-secret";

const server = require("../src/app").default;
const MemberModel = require("../src/schema/Member.model").default;
const ProductModel = require("../src/schema/Product.model").default;

let base = "";
const id = "65f000000000000000000001";

const call = async (method: string, path: string, body?: object, cookie = "") => {
  const res = await fetch(base + path, {
    method,
    redirect: "manual",
    headers: { "content-type": "application/json", cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, text: await res.text(), cookie: res.headers.get("set-cookie") || "" };
};
const rejected = (text: string) => text.includes("You are not authenticated");

before(async () => {
  await mongoose.connect(url);
  await mongoose.connection.db.dropDatabase();
  await MemberModel.init();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  await ProductModel.collection.insertOne({
    _id: new mongoose.Types.ObjectId(id), productName: "Original", productPrice: 10,
    productStatus: "PROCESS", productImages: [],
  });
});

after(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  server.close();
  setTimeout(() => process.exit(), 500).unref(); // the session store keeps its own connection
});

const PROTECTED: [string, string][] = [
  ["GET", "/admin/product/all"],
  ["POST", "/admin/product/create"],
  ["POST", `/admin/product/${id}`],
  ["GET", "/admin/user/all"],
  ["POST", "/admin/user/edit"],
  ["GET", "/admin/event/all"],
  ["POST", "/admin/event/create"],
  ["POST", `/admin/event/${id}`],
  ["DELETE", `/admin/event/${id}`],
  ["GET", "/admin/order/all"],
  ["POST", "/admin/order/approve"],
  ["POST", "/admin/order/reject"],
];

for (const [method, path] of PROTECTED) {
  test(`logged out is rejected: ${method} ${path}`, async () => {
    const res = await call(method, path, method === "GET" ? undefined : { productName: "Hacked" });
    assert.ok(rejected(res.text), `not rejected: ${res.status} ${res.text.slice(0, 80)}`);
  });
}

test("the product was not changed", async () => {
  const product = await ProductModel.findById(id).lean();
  assert.equal(product.productName, "Original");
});

const newUser = (nick: string, phone: string) => ({ memberNick: nick, memberPhone: phone, memberPassword: "pass12345" });

test("signup cannot create an admin", async () => {
  await call("POST", "/member/signup", { ...newUser("mallory", "1"), memberType: "SELLER", memberPoints: 999 });
  const member = await MemberModel.findOne({ memberNick: "mallory" }).lean();
  assert.equal(member.memberType, "USER");
  assert.equal(member.memberPoints, 0);
});

test("profile update cannot make a user an admin", async () => {
  const signup = await call("POST", "/member/signup", newUser("eve", "2"));
  const cookie = signup.cookie.split(";")[0];
  await call("POST", "/member/update", { memberType: "SELLER", memberDesc: "hi" }, cookie);
  await call("POST", "/member/update", { $set: { memberType: "SELLER" } }, cookie);
  const member = await MemberModel.findOne({ memberNick: "eve" }).lean();
  assert.equal(member.memberType, "USER");
  assert.equal(member.memberDesc, "hi"); // normal fields still work
});

test("a normal user logged in at /admin is still rejected", async () => {
  const login = await call("POST", "/admin/login", { memberNick: "eve", memberPassword: "pass12345" });
  const res = await call("POST", `/admin/product/${id}`, { productName: "Hacked" }, login.cookie.split(";")[0]);
  assert.ok(rejected(res.text));
});

test("the admin can still edit a product", async () => {
  await MemberModel.updateOne({ memberNick: "eve" }, { memberType: "SELLER" });
  const login = await call("POST", "/admin/login", { memberNick: "eve", memberPassword: "pass12345" });
  const res = await call("POST", `/admin/product/${id}`, { productName: "Edited" }, login.cookie.split(";")[0]);
  assert.equal(res.status, 200);
  assert.equal((await ProductModel.findById(id).lean()).productName, "Edited");
});

test("when an admin exists, logged-out signup stores no file", async () => {
  const count = () => require("fs").readdirSync("uploads/members").length;
  const start = count();
  const form = new FormData();
  form.append("memberNick", "second");
  form.append("memberImage", new Blob(["x"]), "x.png");
  await fetch(base + "/admin/signup", { method: "POST", body: form });
  assert.equal(count(), start);
});
