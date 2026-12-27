// Run: MONGO_URL=mongodb://127.0.0.1:27018/baraka_test npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import mongoose from "mongoose";
import { seedContent, EVENTS, SUMMARIES } from "../src/seed/content";
import EventModel from "../src/schema/Event.model";

const url = process.env.MONGO_URL || "";
if (!/_test(\?|$)/.test(url) || url.includes("mongodb.net"))
  throw new Error("MONGO_URL must be a local database ending with _test");

const cwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "baraka-seed-"));
const quiet = () => {};
const orderedId = new mongoose.Types.ObjectId();

before(async () => {
  await mongoose.connect(url);
  await mongoose.connection.db.dropDatabase();
  process.chdir(tmp); // images go to "<cwd>/uploads"
  fs.mkdirSync(path.join(tmp, "uploads", "events"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "uploads", "events", "junk.png"), "x");
  await mongoose.connection.db.collection("products").insertMany([
    { productName: "aaaaa", productDesc: "good" }, // junk, not in any order: deleted
    { _id: orderedId, productName: "bbbb", productDesc: "great", productStatus: "PROCESS" }, // junk, in an order: hidden
    { productName: "Mathematiics", productAuthor: "Jaden Maren", productDesc: "sdfgdsggsgerhreger" },
    { productName: "Quantum Mechanics", productAuthor: "Someone Real", productDesc: "a real book" }, // other author: kept
    { productName: "1984", productAuthor: "George Orwell", productFormat: "HARDCOPY", productDesc: "sfdsfdsfsdfsd" },
    { productName: "1984", productAuthor: "George Orwell", productFormat: "PAPERBACK", productDesc: "fsfgwfwef" },
    { productName: " The Boy in the Striped Pijamas", productDesc: "sfdsfdsdsfdssserg" },
    { productName: "A Mind At Play", productAuthor: "Jimmy Soni & Rob Parkinson", productDesc: "An edited, real description." },
    { productName: "Atomic Habits ", productDesc: SUMMARIES[4].startsWith + " that small efforts..." },
  ]);
  await mongoose.connection.db.collection("orderItems").insertOne({ productId: orderedId });
  await mongoose.connection.db.collection("events").insertOne({ title: "fffdfd", img: "events/junk.png" });
});

after(async () => {
  process.chdir(cwd);
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});

const all = (name: string) => mongoose.connection.db.collection(name).find().toArray();

test("a dry run changes nothing", async () => {
  await seedContent(true, quiet);
  assert.equal((await all("products")).length, 9);
  assert.equal((await all("events")).length, 1);
  assert.ok(fs.existsSync(path.join(tmp, "uploads", "events", "junk.png")));
});

test("seed cleans up and adds valid events with images", async () => {
  const result = await seedContent(false, quiet);
  assert.deepEqual(result, {
    deletedProducts: 3, // aaaaa, Mathematiics and the PAPERBACK 1984
    hiddenProducts: 1,
    shortened: 1,
    tidied: 4,
    deletedEvents: 1,
    addedEvents: EVENTS.length,
  });
});

test("the right products remain, with tidy names and descriptions", async () => {
  const products = await all("products");
  const visible = products.filter((p) => p.productStatus !== "DELETE");
  assert.deepEqual(
    visible.map((p) => p.productName).sort(),
    ["1984", "A Mind At Play", "Atomic Habits", "Quantum Mechanics", "The Boy in the Striped Pyjamas"].sort()
  );
  const hidden = products.find((p) => p.productName === "bbbb");
  assert.equal(hidden?.productStatus, "DELETE"); // kept for order history, hidden from the shop
  assert.equal(products.filter((p) => p.productName === "1984").length, 1);
  assert.equal(products.find((p) => p.productName === "1984")?.productFormat, "HARDCOPY");
  assert.match(products.find((p) => p.productName === "1984")?.productDesc, /dystopian/);
  const mind = products.find((p) => p.productName === "A Mind At Play");
  assert.equal(mind?.productAuthor, "Jimmy Soni & Rob Goodman");
  assert.equal(mind?.productDesc, "An edited, real description."); // a real description is never replaced
});

test("events are valid, have images, and the junk image is set aside", async () => {
  const events = await all("events");
  assert.equal(events.length, EVENTS.length);
  for (const event of events) {
    await new EventModel(event).validate();
    assert.ok(fs.existsSync(path.join(tmp, "uploads", event.img)));
    assert.match(event.img, /\.webp$/);
    assert.ok(event.date.includes("2027"));
  }
  assert.ok(!fs.existsSync(path.join(tmp, "uploads", "events", "junk.png")));
  assert.ok(fs.existsSync(path.join(tmp, "uploads", "_removed", "events", "junk.png")));
});

test("running again changes nothing and keeps admin edits", async () => {
  await mongoose.connection.db.collection("events").updateOne({ title: EVENTS[0].title }, { $set: { date: "moved" } });
  const result = await seedContent(false, quiet);
  assert.deepEqual(result, {
    deletedProducts: 0,
    hiddenProducts: 0,
    shortened: 0,
    tidied: 0,
    deletedEvents: 0,
    addedEvents: 0,
  });
  const events = await all("events");
  assert.equal(events.length, EVENTS.length);
  assert.equal(events.find((e) => e.title === EVENTS[0].title)?.date, "moved");
});
