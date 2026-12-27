// Run: MONGO_URL=mongodb://127.0.0.1:27099/baraka_test npm test
// Uploads go to a temporary folder, never to the real uploads/.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import mongoose from "mongoose";

const url = process.env.MONGO_URL || "";
if (!/_test(\?|$)/.test(url) || url.includes("mongodb.net"))
  throw new Error("MONGO_URL must be a local database ending with _test");
process.env.SESSION_SECRET = "test-session-secret";
process.env.SECRET_TOKEN = "test-token-secret";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "baraka-upload-"));
process.chdir(tmp); // the app reads and writes "<cwd>/uploads"
const server = require("../src/app").default;
const MemberModel = require("../src/schema/Member.model").default;

const bytes = (head: number[] | string, size = 64) => {
  const buf = Buffer.alloc(size);
  Buffer.from(head as any).copy(buf);
  return buf;
};
const JPG = bytes([0xff, 0xd8, 0xff, 0xe0]);
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = bytes("RIFF0000WEBP");
const AVIF = bytes("0000ftypavif");
const HTML = bytes("<script>alert(1)</script>");
const MB5 = 5 * 1024 * 1024;

let base = "";
let cookie = "";
const members = () => {
  const dir = path.join(tmp, "uploads/members");
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
};

const upload = async (content: Buffer, name: string, route = "/member/update", field = "memberImage", accept = "application/json") => {
  const form = new FormData();
  form.append(field, new Blob([content as any], { type: "image/png" }), name); // the browser's type is never trusted
  const res = await fetch(base + route, { method: "POST", headers: { cookie, accept }, body: form });
  return { status: res.status, text: await res.text() };
};

before(async () => {
  await mongoose.connect(url);
  await mongoose.connection.db.dropDatabase();
  await MemberModel.init();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  const res = await fetch(base + "/member/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ memberNick: "uploader", memberPhone: "3", memberPassword: "pass12345" }),
  });
  cookie = (res.headers.get("set-cookie") || "").split(";")[0];
});

after(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  setTimeout(() => process.exit(), 500).unref();
});

for (const [name, content, ext, mime] of [
  ["a.jpg", JPG, ".jpg", "image/jpeg"],
  ["a.png", PNG, ".png", "image/png"],
  ["a.webp", WEBP, ".webp", "image/webp"],
  ["photo.html", PNG, ".png", "image/png"], // real image, bad name: saved with the right extension
] as [string, Buffer, string, string][]) {
  test(`accepted and served with its real type: ${name}`, async () => {
    const res = await upload(content, name);
    assert.equal(res.status, 200, res.text);
    const image: string = JSON.parse(res.text).memberImage;
    assert.ok(image.endsWith(ext), image);
    const served = await fetch(`${base}/uploads/${image}`);
    assert.equal(served.headers.get("content-type"), mime);
    assert.equal(served.headers.get("x-content-type-options"), "nosniff");
  });
}

for (const [label, content, name] of [
  ["an HTML file", HTML, "x.html"],
  ["HTML renamed to .png", HTML, "x.png"],
  ["SVG", bytes('<svg xmlns="http://www.w3.org/2000/svg">'), "x.svg"],
  ["AVIF", AVIF, "x.jpg"],
  ["an empty file", Buffer.alloc(0), "x.png"],
] as [string, Buffer, string][]) {
  test(`rejected, nothing saved: ${label}`, async () => {
    const start = members();
    const res = await upload(content, name);
    assert.equal(res.status, 400);
    assert.match(res.text, /Only JPG, PNG or WEBP/);
    assert.deepEqual(members(), start);
  });
}

test("5 MB is allowed, one byte more is rejected", async () => {
  assert.equal((await upload(bytes([0xff, 0xd8, 0xff], MB5), "ok.jpg")).status, 200);
  const start = members();
  const res = await upload(bytes([0xff, 0xd8, 0xff], MB5 + 1), "big.jpg");
  assert.equal(res.status, 400);
  assert.match(res.text, /5 MB or smaller/);
  assert.deepEqual(members(), start);
});

test("a normal form post gets a popup, not raw JSON", async () => {
  const res = await upload(HTML, "x.png", "/member/update", "memberImage", "text/html");
  assert.equal(res.status, 400);
  assert.match(res.text, /<script>alert\("Only JPG/);
});

test("payment image is checked too", async () => {
  const res = await upload(HTML, "pay.png", "/order/update", "paymentImage");
  assert.equal(res.status, 400);
  assert.match(res.text, /Only JPG, PNG or WEBP/);
});

test("products: one bad file rejects all of them", async () => {
  await MemberModel.updateOne({ memberNick: "uploader" }, { memberType: "SELLER" });
  const login = await fetch(base + "/admin/login", {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ memberNick: "uploader", memberPassword: "pass12345" }),
  });
  const form = new FormData();
  form.append("productImages", new Blob([JPG as any]), "good.jpg");
  form.append("productImages", new Blob([HTML as any]), "bad.jpg");
  const res = await fetch(base + "/admin/product/create", {
    method: "POST",
    headers: { cookie: (login.headers.get("set-cookie") || "").split(";")[0] },
    body: form,
  });
  assert.equal(res.status, 400);
  assert.equal(fs.existsSync(path.join(tmp, "uploads/products")), false);
});

test("an old non-image file is downloaded, never shown as a page", async () => {
  fs.mkdirSync(path.join(tmp, "uploads/members"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "uploads/members/old.html"), HTML);
  const res = await fetch(base + "/uploads/members/old.html");
  assert.equal(res.headers.get("content-type"), "application/octet-stream");
  assert.equal(res.headers.get("content-disposition"), "attachment");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
});

test("an old AVIF file named .jpg is served as AVIF", async () => {
  fs.writeFileSync(path.join(tmp, "uploads/members/old.jpg"), AVIF);
  const res = await fetch(base + "/uploads/members/old.jpg");
  assert.equal(res.headers.get("content-type"), "image/avif");
});
