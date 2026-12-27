/**
 * Re-runnable content seed: removes test products/events, shortens pasted book
 * descriptions, tidies the remaining books and adds sample events. Safe to run again.
 *
 *   local:  MONGO_URL=mongodb://127.0.0.1:27018/Baraka npx ts-node src/seed/content.ts
 *   server: docker compose exec api node dist/seed/content.js --dry-run
 *           docker compose exec api node dist/seed/content.js --confirm-live
 */
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import mongoose from "mongoose";

// Exact names only (plus the author where a name could be a real book), so a real
// book can never match by accident.
export const JUNK_PRODUCTS: { name: string; author?: string }[] = [
  { name: "aaaaa" },
  { name: "bbbb" },
  { name: "aaaa" },
  { name: "wewew" },
  { name: "Steak" },
  { name: "Mathematiics", author: "Jaden Maren" }, // template cover, made-up author
  { name: "Quantum Mechanics", author: "Alexander S.Johnsson" }, // template cover, made-up author
];
export const JUNK_EVENTS = ["aaaaa", "fffdfd"];

// The same book listed twice: drop the extra format, but only while the one to keep exists.
export const DUPLICATES = [{ name: "1984", author: "George Orwell", drop: "PAPERBACK", keep: "HARDCOPY" }];

// Typos and stray spaces. Names are trimmed first, then looked up here.
export const TITLE_FIXES: Record<string, string> = {
  "The Boy in the Striped Pijamas": "The Boy in the Striped Pyjamas",
};
export const AUTHOR_FIXES = [
  { name: "A Mind At Play", from: "Jimmy Soni & Rob Parkinson", to: "Jimmy Soni & Rob Goodman" },
];

// One-line blurbs for kept books whose description is only keyboard mash ("sfdsfdsf").
// Used only while the current text is under 30 characters with no spaces.
export const BLURBS: Record<string, string> = {
  "The Picture of Dorian Gray":
    "Oscar Wilde's only novel: a handsome young man's portrait ages in his place while he hides the cost of a life given to pleasure. A sharp, witty Gothic classic about vanity and conscience.",
  "A Mind At Play":
    "The life of Claude Shannon, who founded information theory and helped lay the groundwork for the digital age, told with his playful side included.",
  "1984":
    "George Orwell's dystopian classic about a country where the Party watches everyone and rewrites the truth, and the clerk who quietly rebels.",
  "Sherlock Holmes":
    "Arthur Conan Doyle's detective stories, with the brilliant Sherlock Holmes and his friend Dr. Watson solving cases through sharp observation in Victorian London.",
  "The Boy in the Striped Pyjamas":
    "The son of a Nazi commandant befriends a boy on the other side of a fence. Told through a child's eyes, it slowly shows what lies behind it.",
  "The Book of Why":
    "Judea Pearl explains the science of cause and effect, and why data alone cannot tell us why things happen. Written for general readers.",
  "The Book Thief":
    "Narrated by Death in Nazi Germany, the story of Liesel, a young girl who steals books and shares them with the people around her.",
  "Garlic & the Vampire":
    "A funny, gentle graphic novel by Bree Paulsen with warm illustrations and a cosy village setting, aimed at younger readers.",
  "Crime and Punishment":
    "Dostoevsky's novel of a poor student in St Petersburg who commits a murder and is consumed by guilt, part thriller, part inquiry into conscience.",
  "Harry Potter":
    "J.K. Rowling's fantasy opener: a boy learns on his eleventh birthday that he is a wizard and heads off to Hogwarts School.",
};

// A description is replaced only while it still starts with the old pasted text,
// so later edits made in the admin are never overwritten.
export const SUMMARIES = [
  {
    startsWith: '"The Secret Science of Baby"',
    text: "Science journalist Michael Banks looks at pregnancy, birth and the first years of life through physics, biology and chemistry. It is not a parenting manual: it explains why babies and their parents' bodies work the way they do, with stories from the author's own life as a father.",
  },
  {
    startsWith: "Oliver Twist; or, The Parish Boy",
    text: "An orphan raised in a workhouse runs away to London and falls in with Fagin's gang of young pickpockets. Dickens follows Oliver's struggle to stay good while showing how harshly Victorian England treated its poor.",
  },
  {
    startsWith: "In Thinking, Fast and Slow",
    text: "Nobel laureate Daniel Kahneman describes two ways we think: one quick and intuitive, the other slow and careful. Drawing on decades of research, he shows where our shortcuts mislead us and how that affects everyday choices.",
  },
  {
    startsWith: "A Promised Land is the first",
    text: "The first volume of Barack Obama's presidential memoir runs from his early life to the middle of 2011. He writes about the 2008 campaign, the hard decisions of his first term and what the job asked of his family.",
  },
  {
    startsWith: "Atomic Habits quotes emphasize",
    text: "James Clear explains how very small changes, repeated every day, add up to big results. The book offers practical ways to build good habits and drop bad ones by shaping your surroundings and your sense of who you are.",
  },
  {
    startsWith: "What Do You Want Out of Life?:",
    text: "Philosopher Valerie Tiberius helps readers work out what they truly value and what to do when those values pull in different directions. It is a guide to thinking things through rather than a list of rules for success.",
  },
  {
    startsWith: "Ownership: It is a wholly-owned",
    text: "Santiago, a young shepherd from Spain, sets out for the Egyptian pyramids after dreaming of a treasure there. His journey becomes a simple, hopeful fable about listening to your heart and following your purpose.",
  },
];

// In date order: the first one is shown first on the home page.
export const EVENTS = [
  {
    slug: "book-club",
    title: "Busan Book Club: The Alchemist",
    desc: "A relaxed monthly talk about one book. This time: Paulo Coelho's The Alchemist.",
    fullDesc:
      "Read the book at your own pace, then join us to talk about it over tea. We start with a few easy questions, so you can join even if you have not finished. New members are welcome. Free, up to 15 people.",
    date: "Thu, 18 February 2027, 7:00 PM",
    location: "Baraka Reading Room, Seomyeon, Busan",
    host: "Baraka Books team",
  },
  {
    slug: "story-time",
    title: "Children's Story Time",
    desc: "Picture books read aloud, songs and a small craft for ages 3 to 7.",
    fullDesc:
      "A cheerful hour for young readers and their grown-ups. We read two or three picture books aloud in English and Korean, sing together and make a simple bookmark to take home. Free. Please stay with your child.",
    date: "Sat, 6 March 2027, 11:00 AM",
    location: "Baraka Kids Corner, Haeundae, Busan",
    host: "Baraka Books volunteers",
  },
  {
    slug: "author-talk",
    title: "Author Talk: Writing Between Two Cultures",
    desc: "A local author on language, home and finding a voice, followed by Q&A.",
    fullDesc:
      "Hear how a writer turns life between languages and countries into stories. The talk is followed by questions from the audience and time to meet other readers. Free entry, but seats are limited.",
    date: "Sat, 10 April 2027, 3:00 PM",
    location: "Baraka Books Lounge, Hongdae, Seoul",
    host: "Guest author",
  },
  {
    slug: "writing-workshop",
    title: "Writing Workshop: Your First Short Story",
    desc: "A hands-on afternoon: find an idea, build a character, write an opening.",
    fullDesc:
      "For beginners and anyone who wants to start again. Through short exercises you will find an idea, shape a character and write the first page of a story. Sharing your work is optional. Bring a notebook or laptop. Up to 12 people.",
    date: "Sat, 22 May 2027, 2:00 PM",
    location: "Baraka Studio, Seongsu, Seoul",
    host: "Baraka writing mentor",
  },
  {
    slug: "reading-challenge",
    title: "Summer Reading Challenge",
    desc: "Read five books in three months, at your own pace. All ages welcome.",
    fullDesc:
      "Pick any five books between June and August and note them on your challenge card. Get the card at the desk or join online. Everyone who finishes gets a small reward and an invitation to our end-of-summer meetup.",
    date: "1 June to 31 August 2027",
    location: "Baraka Books, Busan and Seoul",
    host: "Baraka Books team",
  },
];

// Images of removed records go to uploads/_removed/ (not deleted), unless something else still uses them.
async function moveImagesAway(db: typeof mongoose.connection.db, images: string[], dryRun: boolean, log: (l: string) => void) {
  for (const rel of images) {
    const used =
      (await db.collection("events").countDocuments({ img: rel })) +
      (await db.collection("products").countDocuments({ productImages: rel }));
    const from = path.join(process.cwd(), "uploads", rel);
    if (used > 0 || !fs.existsSync(from)) continue;
    log(`Move unused image ${rel} to uploads/_removed/`);
    if (dryRun) continue;
    const to = path.join(process.cwd(), "uploads", "_removed", rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
  }
}

export async function seedContent(dryRun = false, log: (line: string) => void = console.log) {
  const db = mongoose.connection.db;
  const products = db.collection("products");
  const events = db.collection("events");
  const orderItems = db.collection("orderItems");

  // Junk and duplicate products. One that is already in an order is hidden (status DELETE,
  // the app's own soft delete) instead of removed, so order history keeps working.
  const junk = [];
  for (const j of JUNK_PRODUCTS)
    junk.push(...(await products.find({ productName: j.name, ...(j.author ? { productAuthor: j.author } : {}) }).toArray()));
  const duplicates = [];
  for (const d of DUPLICATES) {
    const twin = await products.countDocuments({
      productName: d.name,
      productAuthor: d.author,
      productFormat: d.keep,
      productStatus: { $ne: "DELETE" },
    });
    if (twin) duplicates.push(...(await products.find({ productName: d.name, productAuthor: d.author, productFormat: d.drop }).toArray()));
  }
  let deletedProducts = 0;
  let hiddenProducts = 0;
  for (const p of [...junk, ...duplicates]) {
    const inOrders = await orderItems.countDocuments({ productId: p._id });
    if (inOrders > 0) {
      if (p.productStatus === "DELETE") continue; // already hidden by an earlier run
      log(`Hide product (in ${inOrders} order item(s)): ${p.productName}`);
      if (!dryRun) await products.updateOne({ _id: p._id }, { $set: { productStatus: "DELETE", updatedAt: new Date() } });
      hiddenProducts++;
    } else {
      log(`Delete product: ${p.productName}${p.productFormat ? ` (${p.productFormat})` : ""}`);
      if (!dryRun) await products.deleteOne({ _id: p._id });
      await moveImagesAway(db, p.productImages || [], dryRun, log);
      deletedProducts++;
    }
  }
  if (!junk.length && !duplicates.length) log("Test products to delete: none");

  let shortened = 0;
  for (const product of await products.find().toArray()) {
    const current = String(product.productDesc || "").trim();
    const summary = SUMMARIES.find((s) => current.startsWith(s.startsWith));
    if (!summary) continue;
    log(`Shorten description: ${String(product.productName).trim()} (${current.length} -> ${summary.text.length})`);
    if (!dryRun)
      await products.updateOne({ _id: product._id }, { $set: { productDesc: summary.text, updatedAt: new Date() } });
    shortened++;
  }

  // Tidy the remaining books: trimmed names, typo fixes, author fixes, blurbs for mash descriptions.
  let tidied = 0;
  for (const product of await products.find({ productStatus: { $ne: "DELETE" } }).toArray()) {
    const trimmed = String(product.productName || "").trim();
    const name = TITLE_FIXES[trimmed] || trimmed;
    const set: Record<string, string> = {};
    if (name !== product.productName) set.productName = name;
    const authorFix = AUTHOR_FIXES.find((a) => a.name === name && a.from === product.productAuthor);
    if (authorFix) set.productAuthor = authorFix.to;
    const desc = String(product.productDesc || "").trim();
    if (BLURBS[name] && desc.length < 30 && !/\s/.test(desc)) set.productDesc = BLURBS[name];
    if (!Object.keys(set).length) continue;
    log(`Tidy book: ${name} (${Object.keys(set).join(", ")})`);
    if (!dryRun) await products.updateOne({ _id: product._id }, { $set: { ...set, updatedAt: new Date() } });
    tidied++;
  }

  const junkEvents = await events.find({ title: { $in: JUNK_EVENTS } }).toArray();
  log(`Test events to delete: ${junkEvents.map((e) => e.title).join(", ") || "none"}`);
  if (!dryRun && junkEvents.length) await events.deleteMany({ _id: { $in: junkEvents.map((e) => e._id) } });
  await moveImagesAway(db, junkEvents.map((e) => e.img).filter(Boolean), dryRun, log);

  const folder = path.join(process.cwd(), "uploads", "events");
  const start = Date.now();
  let added = 0;
  for (const [index, { slug, ...event }] of EVENTS.entries()) {
    const exists = await events.findOne({ title: event.title });
    log(`${exists ? "Keep" : "Add"} event: ${event.title}`);
    if (dryRun) continue;
    fs.mkdirSync(folder, { recursive: true });
    fs.copyFileSync(path.join(__dirname, "images", `${slug}.webp`), path.join(folder, `seed-${slug}.webp`));
    if (exists) continue; // never overwrite an event edited in the admin
    const createdAt = new Date(start - index * 1000); // the home page sorts newest first
    await events.insertOne({ ...event, img: `events/seed-${slug}.webp`, createdAt, updatedAt: createdAt, __v: 0 });
    added++;
  }
  return { deletedProducts, hiddenProducts, shortened, tidied, deletedEvents: junkEvents.length, addedEvents: added };
}

async function main() {
  dotenv.config({ path: path.join(process.cwd(), ".env") }); // a set MONGO_URL wins
  const url = process.env.MONGO_URL;
  if (!url) throw new Error("MONGO_URL is not set");
  const dryRun = process.argv.includes("--dry-run");
  const hosts = url.replace(/^mongodb(\+srv)?:\/\//, "").split("/")[0].split("@").pop() as string;
  const local = hosts.split(",").every((h) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h));
  if (!local && !dryRun && !process.argv.includes("--confirm-live")) {
    throw new Error("This is not a local database. Run with --dry-run first, then --confirm-live.");
  }

  await mongoose.connect(url);
  console.log(`${local ? "Local" : "LIVE"} database "${mongoose.connection.name}"${dryRun ? " (dry run, nothing changes)" : ""}`);
  console.log(await seedContent(dryRun));
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
