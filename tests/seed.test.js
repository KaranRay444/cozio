const test = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const {
  SEED_LISTINGS,
  SEED_HOSTS,
  buildListing,
  isJunkLike,
  assessListings,
} = require("../init/seed");
const Listing = require("../models/listing");

const CATEGORIES = Listing.schema.path("category").enumValues;

test("seed has ~18+ listings with unique seedKeys and titles", () => {
  assert.ok(SEED_LISTINGS.length >= 18, `only ${SEED_LISTINGS.length} seed listings`);
  assert.equal(new Set(SEED_LISTINGS.map((l) => l.seedKey)).size, SEED_LISTINGS.length);
  assert.equal(new Set(SEED_LISTINGS.map((l) => l.title)).size, SEED_LISTINGS.length);
});

test("every seed listing is valid: category, India coords, price, images, rating", () => {
  const hostKeys = new Set(SEED_HOSTS.map((h) => h.key));
  const allImages = [];
  for (const seed of SEED_LISTINGS) {
    assert.ok(CATEGORIES.includes(seed.category), `${seed.seedKey}: bad category ${seed.category}`);
    assert.ok(hostKeys.has(seed.host), `${seed.seedKey}: unknown host ${seed.host}`);
    const [lng, lat] = seed.coords;
    assert.ok(lng >= 68 && lng <= 97.5, `${seed.seedKey}: lng ${lng} outside India`);
    assert.ok(lat >= 6 && lat <= 37.5, `${seed.seedKey}: lat ${lat} outside India`);
    assert.ok(seed.price > 0, `${seed.seedKey}: price must be > 0`);
    assert.ok(seed.desc.trim().length > 80, `${seed.seedKey}: desc too short`);
    assert.ok(seed.ratingAvg >= 4.5 && seed.ratingAvg <= 4.95, `${seed.seedKey}: ratingAvg ${seed.ratingAvg}`);
    assert.ok(seed.ratingCount > 0, `${seed.seedKey}: ratingCount`);
    assert.ok(seed.maxGuests >= 1 && seed.bedrooms >= 1 && seed.bathrooms >= 1);
    assert.equal(seed.images.length, 3, `${seed.seedKey}: needs 3 gallery images`);
    allImages.push(...seed.images);
  }
  assert.equal(new Set(allImages).size, allImages.length, "seed images should be unique");
});

test("buildListing produces a mongoose-valid published listing", async () => {
  const owner = new mongoose.Types.ObjectId();
  for (const seed of SEED_LISTINGS) {
    const doc = buildListing(seed, owner);
    assert.equal(doc.status, "published");
    assert.equal(doc.country, "India");
    assert.equal(doc.geometry.type, "Point");
    assert.deepEqual(doc.geometry.coordinates, seed.coords);
    assert.equal(doc.images.length, 3);
    assert.equal(doc.img.url, doc.images[0].url);
    for (const image of doc.images) {
      assert.match(image.url, /^https:\/\/images\.unsplash\.com\/photo-/);
    }
    const listing = new Listing(doc);
    const err = listing.validateSync();
    assert.equal(err, undefined, `${seed.seedKey}: ${err && err.message}`);
  }
});

test("seed hosts are demo hosts with example emails", () => {
  assert.ok(SEED_HOSTS.length >= 3);
  for (const host of SEED_HOSTS) {
    assert.match(host.email, /@cozio\.example$/);
    assert.ok(host.username.length > 0);
  }
  assert.equal(new Set(SEED_HOSTS.map((h) => h.email)).size, SEED_HOSTS.length);
});

test("isJunkLike is conservative", () => {
  assert.equal(isJunkLike({ title: "villa 01", desc: "asdf", ratingCount: 0, reviews: [] }), true);
  assert.equal(isJunkLike({ title: "x", desc: "", ratingCount: 0 }), true);
  // Any real signal disqualifies junk status.
  assert.equal(isJunkLike({ desc: "short", ratingCount: 3, reviews: [] }), false);
  assert.equal(isJunkLike({ desc: "a".repeat(120), ratingCount: 0, reviews: [] }), false);
  assert.equal(isJunkLike({ desc: "short", ratingCount: 0, reviews: ["r1"] }), true); // gibberish stub + test reviews = junk (prod "villa 01")
  assert.equal(isJunkLike({ desc: "Lovely quiet home near the beach with garden", ratingCount: 0, reviews: ["r1"] }), false);
  assert.equal(isJunkLike({ seedKey: "goa-assagao-villa", desc: "", ratingCount: 0 }), false);
  assert.equal(isJunkLike(null), false);
});

test("assessListings: seed whenever showcase catalogue incomplete", () => {
  const junk = { title: "villa 01", desc: "test", ratingCount: 0, reviews: [] };
  const real = { title: "Real home", desc: "a".repeat(120), ratingCount: 0, reviews: [] };
  const seeded = SEED_LISTINGS.map((s) => ({ seedKey: s.seedKey }));

  assert.equal(assessListings([]).needsSeed, true);
  assert.equal(assessListings([junk, junk]).needsSeed, true);
  assert.equal(assessListings([junk, junk]).allJunk, true);
  // Mixed real + junk: do not seed on boot, do not touch the junk.
  assert.equal(assessListings([junk, real]).needsSeed, true); // additive upsert is safe
  assert.equal(assessListings([junk, real]).allJunk, false);
  assert.equal(assessListings([real]).needsSeed, true);
  // Already seeded: nothing to do (idempotent boot).
  assert.equal(assessListings(seeded).needsSeed, false);
  assert.equal(assessListings(seeded).seedComplete, true);
  assert.equal(assessListings([...seeded, junk]).needsSeed, false);
});
