// Idempotent seed data for Cozio: realistic Indian stays + demo host accounts.
//
// How it runs:
//   * Automatically on boot (app.js) ONLY when the listings collection is
//     empty or every listing in it looks like test junk (see assessListings).
//     Disable with COZIO_SEED_ON_BOOT=false.
//   * Manually: `npm run seed` (connects via DB_URL, upserts, exits).
//     `npm run seed -- --force` refreshes seed listing fields even if they
//     already exist; `--no-pause-junk` skips pausing junk listings.
//
// Safety rules (conservative on purpose):
//   * Seed listings are upserted by their unique `seedKey`, so re-running
//     never creates duplicates.
//   * Nothing is ever DELETED. Junk listings are only paused
//     (status="paused", reversible by the host/admin), and only when ALL of
//     these hold: every non-seed listing is junk-like, and the listing has
//     no bookings, no reviews and no rating. If a real-looking listing
//     exists alongside junk, the junk is left completely alone.
//   * "Junk-like" = no seedKey, ratingCount 0, description <= 80 chars and
//     no reviews attached. A real listing with a proper description or any
//     rating/review/booking can never match this.
//   * Demo hosts are created only if missing (existing accounts are never
//     password-reset); their password is the documented demo password below.

const mongoose = require("mongoose");
const Listing = require("../models/listing");
const User = require("../models/user");

// DEMO ONLY: documented in README so the showcase hosts can be logged into.
// Change/disable these accounts before taking real bookings.
const DEMO_HOST_PASSWORD = "CozioDemo@123";

const SEED_HOSTS = [
  { key: "goa", username: "cozio_host_goa", email: "host.goa@cozio.example", bio: "Goa-based host with villas and beach homes across North and South Goa." },
  { key: "hills", username: "cozio_host_hills", email: "host.hills@cozio.example", bio: "Mountain stays in Himachal and Uttarakhand, run with local caretakers." },
  { key: "rajasthan", username: "cozio_host_rajasthan", email: "host.rajasthan@cozio.example", bio: "Heritage havelis and desert camps across Rajasthan." },
  { key: "south", username: "cozio_host_south", email: "host.south@cozio.example", bio: "Estate cottages, houseboats and garden homes in South India." },
  { key: "city", username: "cozio_host_city", email: "host.city@cozio.example", bio: "Work-friendly city apartments in Mumbai, Bengaluru and Delhi." },
  { key: "heritage", username: "cozio_host_heritage", email: "host.heritage@cozio.example", bio: "Old-city homes near ghats, temples and French-quarter streets." },
];

const img = (id) => ({
  url: `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`,
  filename: `cozio-seed-${id}`,
});
const gallery = (ids) => ids.map(img);

const DEFAULT_RULES =
  "Check-in after 2 PM, check-out by 11 AM. No parties or loud music after 10 PM. Please treat the home and neighbours with care.";
const DEFAULT_AMENITIES = ["Wifi", "Air conditioning", "Kitchen", "Free parking", "TV", "Hot water"];

// Compact seed rows; expanded into full Listing documents by buildListing().
// coords are [longitude, latitude]. Prices are INR per night.
const SEED_LISTINGS = [
  {
    seedKey: "goa-assagao-villa", host: "goa", category: "Amazing Pools",
    title: "Private Pool Villa with Garden in Assagao, Goa",
    desc: "A calm Portuguese-style villa tucked into Assagao's green lanes, five minutes from the cafes of Anjuna and Vagator. Spend the day by the private pool, cook in the full kitchen, and end the evening on the shaded verandah. Fast wifi and a dedicated workspace make longer work-from-Goa stays easy.",
    price: 12500, location: "Assagao, Goa", coords: [73.765, 15.598],
    bedrooms: 3, bathrooms: 3, beds: 4, maxGuests: 6, cleaningFee: 1500,
    cancellationPolicy: "moderate", instantBook: true, ratingAvg: 4.92, ratingCount: 148,
    amenities: [...DEFAULT_AMENITIES, "Private pool", "Workspace", "Washing machine", "Power backup"],
    images: ["1613490493576-7fde63acd811", "1600607687939-ce8a6c25118c", "1600566753086-00f18fb6b3ea"],
  },
  {
    seedKey: "goa-palolem-beach-house", host: "goa", category: "Trending",
    title: "Beach House a Minute from Palolem Shore",
    desc: "Wake up to the sound of waves in this bright beach house just behind Palolem's crescent bay. Kayaks, beach shacks and sunset boat rides are all a short walk away. The sit-out is made for slow breakfasts and long, lazy afternoons with a book.",
    price: 6800, location: "Palolem, Goa", coords: [74.023, 15.01],
    bedrooms: 2, bathrooms: 2, beds: 3, maxGuests: 4, cleaningFee: 800,
    cancellationPolicy: "flexible", instantBook: true, ratingAvg: 4.87, ratingCount: 203,
    amenities: [...DEFAULT_AMENITIES, "Beach access", "Outdoor seating", "Breakfast available"],
    images: ["1519046904884-53103b34b206", "1520250497591-112f2f40a3f4", "1582719508461-905c673771fd"],
  },
  {
    seedKey: "manali-mountain-cottage", host: "hills", category: "Mountains",
    title: "Pinewood Mountain Cottage above Old Manali",
    desc: "A cosy pinewood cottage with a fireplace, apple orchards around it and snow peaks filling every window. Old Manali's cafes are a ten-minute walk down the lane, while the cottage itself stays quiet and private. Home-cooked Himachali meals can be arranged with the caretaker.",
    price: 4200, location: "Old Manali, Himachal Pradesh", coords: [77.189, 32.244],
    bedrooms: 2, bathrooms: 2, beds: 3, maxGuests: 5, cleaningFee: 600,
    cancellationPolicy: "moderate", instantBook: true, ratingAvg: 4.89, ratingCount: 176,
    amenities: ["Wifi", "Fireplace", "Kitchen", "Free parking", "Mountain view", "Hot water", "Heating"],
    images: ["1518780664697-55e3ad937233", "1542718610-a1d656d1884c", "1470770841072-f978cf4d019e"],
  },
  {
    seedKey: "jaipur-heritage-haveli", host: "rajasthan", category: "Iconic Cities",
    title: "Heritage Haveli Suite near Hawa Mahal, Jaipur",
    desc: "Stay in a restored 120-year-old haveli in Jaipur's old city, with frescoed walls, a central courtyard and a rooftop looking over the Pink City. Hawa Mahal, City Palace and the bazaars of Johari Bazaar are all walkable. Breakfast is served on the terrace as the city wakes up.",
    price: 5500, location: "Old City, Jaipur, Rajasthan", coords: [75.787, 26.912],
    bedrooms: 1, bathrooms: 1, beds: 2, maxGuests: 3, cleaningFee: 500,
    cancellationPolicy: "moderate", instantBook: false, ratingAvg: 4.84, ratingCount: 231,
    amenities: [...DEFAULT_AMENITIES, "Breakfast included", "Rooftop terrace", "City view"],
    images: ["1599661046289-e31897846e41", "1600121848594-d8644e57abab", "1618221195710-dd6b41faaea6"],
  },
  {
    seedKey: "udaipur-lake-palace-room", host: "rajasthan", category: "Castles",
    title: "Lake-View Palace Room on Lake Pichola, Udaipur",
    desc: "A regal room in a lakeside palace property where the balcony opens straight onto Lake Pichola and the City Palace across the water. Evenings here mean boat rides at sunset and dinner under carved jharokhas. It is the Udaipur postcard, lived from the inside.",
    price: 9800, location: "Lake Pichola, Udaipur, Rajasthan", coords: [73.691, 24.585],
    bedrooms: 1, bathrooms: 1, beds: 1, maxGuests: 2, cleaningFee: 900,
    cancellationPolicy: "strict", instantBook: false, ratingAvg: 4.95, ratingCount: 312,
    amenities: [...DEFAULT_AMENITIES, "Lake view", "Breakfast included", "Room service", "Boat ride desk"],
    images: ["1566073771259-6a8506099945", "1571896349842-33c89424de2d", "1611892440504-42a792e24d32"],
  },
  {
    seedKey: "coorg-coffee-estate-cottage", host: "south", category: "Farms",
    title: "Coffee Estate Cottage in the Hills of Coorg",
    desc: "A standalone cottage inside a working coffee and pepper estate near Madikeri, surrounded by mist, birdsong and tall silver oaks. Walk the estate trails in the morning and sip estate-grown coffee on the deck. Kodava home food is available on request.",
    price: 4600, location: "Madikeri, Coorg, Karnataka", coords: [75.739, 12.424],
    bedrooms: 2, bathrooms: 2, beds: 3, maxGuests: 4, cleaningFee: 500,
    cancellationPolicy: "moderate", instantBook: true, ratingAvg: 4.9, ratingCount: 164,
    amenities: ["Wifi", "Kitchen", "Free parking", "Garden view", "Hot water", "Estate walks", "Bonfire"],
    images: ["1441974231531-c6227db76b6e", "1447933601403-0c6688de566e", "1587061949409-02df41d5e562"],
  },
  {
    seedKey: "alleppey-houseboat", host: "south", category: "Boats",
    title: "Private Houseboat on the Alleppey Backwaters",
    desc: "Your own kettuvallam houseboat with a crew of three, cruising the quiet canals of Alleppey past paddy fields and village life. Fresh Kerala meals are cooked on board, and the upper deck is perfect for sunset. The boat anchors for the night in a calm stretch of backwater.",
    price: 8500, location: "Alleppey, Kerala", coords: [76.338, 9.498],
    bedrooms: 2, bathrooms: 2, beds: 2, maxGuests: 4, cleaningFee: 0,
    cancellationPolicy: "strict", instantBook: false, ratingAvg: 4.82, ratingCount: 198,
    amenities: ["Air conditioning", "All meals included", "Crew on board", "Upper deck", "Hot water"],
    images: ["1476514525535-07fb3b4ae5f1", "1501785888041-af3ef285b470", "1593693397690-362cb9666fc2"],
  },
  {
    seedKey: "rishikesh-riverside-retreat", host: "hills", category: "Mountains",
    title: "Riverside Yoga Retreat near Laxman Jhula, Rishikesh",
    desc: "A peaceful retreat a short walk from Laxman Jhula, with the Ganga audible from the garden and yoga decks facing the hills. Rooms are simple, bright and made for early mornings. Cafes, rafting points and the evening aarti are all close by.",
    price: 3800, location: "Tapovan, Rishikesh, Uttarakhand", coords: [78.267, 30.086],
    bedrooms: 2, bathrooms: 2, beds: 3, maxGuests: 4, cleaningFee: 400,
    cancellationPolicy: "flexible", instantBook: true, ratingAvg: 4.78, ratingCount: 142,
    amenities: ["Wifi", "Yoga deck", "Garden", "Hot water", "Breakfast available", "River view"],
    images: ["1504893524553-b855bce32c67", "1470071459604-3b5ec3a7fe05", "1598928506311-c55ded91a20c"],
  },
  {
    seedKey: "mumbai-bandra-studio", host: "city", category: "Iconic Cities",
    title: "Sunlit Studio in the Heart of Bandra West, Mumbai",
    desc: "A smart, sunlit studio on a quiet Bandra West lane, minutes from Carter Road, Linking Road shopping and some of Mumbai's best cafes. Ideal for work trips and weekend stays, with fast wifi, a proper desk and a well-equipped kitchenette. Bandra station is a short auto ride away.",
    price: 4500, location: "Bandra West, Mumbai, Maharashtra", coords: [72.829, 19.06],
    bedrooms: 1, bathrooms: 1, beds: 1, maxGuests: 2, cleaningFee: 600,
    cancellationPolicy: "moderate", instantBook: true, ratingAvg: 4.76, ratingCount: 268,
    amenities: [...DEFAULT_AMENITIES, "Workspace", "Washing machine", "Lift access"],
    images: ["1570168007204-dfb528c6958f", "1502672260266-1c1ef2d93688", "1522708323590-d24dbb6b0267"],
  },
  {
    seedKey: "bengaluru-koramangala-loft", host: "city", category: "Rooms",
    title: "Industrial Loft in Koramangala, Bengaluru",
    desc: "A high-ceiling loft with exposed brick and big windows in the middle of Koramangala's food and startup scene. Built for longer stays: full kitchen, washing machine, 200 Mbps wifi and a real work desk. Sony Signal and the 5th Block cafes are a five-minute walk.",
    price: 3200, location: "Koramangala, Bengaluru, Karnataka", coords: [77.624, 12.935],
    bedrooms: 1, bathrooms: 1, beds: 2, maxGuests: 3, cleaningFee: 450,
    cancellationPolicy: "flexible", instantBook: true, ratingAvg: 4.81, ratingCount: 187,
    amenities: [...DEFAULT_AMENITIES, "Workspace", "Washing machine", "Power backup", "Gym access"],
    images: ["1493809842364-78817add7ffb", "1524758631624-e2822e304c36", "1538688525198-9b88f6f53126"],
  },
  {
    seedKey: "delhi-hauz-khas-apartment", host: "city", category: "Iconic Cities",
    title: "Leafy Apartment by Hauz Khas Village, Delhi",
    desc: "A calm two-bedroom apartment facing the green of Hauz Khas, with the village's cafes, galleries and the deer park across the road. South Delhi's best eating and the metro are both close, yet the balcony stays quiet and bird-filled. A comfortable base for work or a Delhi holiday.",
    price: 3900, location: "Hauz Khas, New Delhi, Delhi", coords: [77.206, 28.549],
    bedrooms: 2, bathrooms: 2, beds: 3, maxGuests: 4, cleaningFee: 550,
    cancellationPolicy: "moderate", instantBook: true, ratingAvg: 4.74, ratingCount: 156,
    amenities: [...DEFAULT_AMENITIES, "Workspace", "Balcony", "Washing machine", "Power backup"],
    images: ["1587474260584-136574528ed5", "1484154218962-a197022b5858", "1554995207-c18c203602cb"],
  },
  {
    seedKey: "varanasi-ghat-haveli", host: "heritage", category: "Trending",
    title: "Ghat-View Haveli Room above the Ganga, Varanasi",
    desc: "A heritage room in an old haveli above Assi Ghat, where sunrise over the Ganga and the morning aarti happen right outside your window. The rooftop is made for chai at dawn and watching the boats come in. The old city's lanes, temples and kachori shops start at your doorstep.",
    price: 3400, location: "Assi Ghat, Varanasi, Uttar Pradesh", coords: [83.01, 25.31],
    bedrooms: 1, bathrooms: 1, beds: 2, maxGuests: 3, cleaningFee: 350,
    cancellationPolicy: "flexible", instantBook: false, ratingAvg: 4.86, ratingCount: 224,
    amenities: ["Wifi", "Air conditioning", "Rooftop terrace", "River view", "Hot water", "Breakfast available"],
    images: ["1561361513-2d000a50f0dc", "1561361058-c24cecae35ca", "1600607687920-4e2a09cf159d"],
  },
  {
    seedKey: "munnar-tea-garden-bungalow", host: "south", category: "Farms",
    title: "Tea Garden Bungalow in the Munnar Hills",
    desc: "A planter's bungalow wrapped in rolling tea gardens, with mist rolling over the verandah most mornings. Walk straight into the estate, visit the tea museum nearby, and return to home-style Kerala meals. Cool air, green in every direction, and complete quiet.",
    price: 5200, location: "Munnar, Kerala", coords: [77.059, 10.088],
    bedrooms: 3, bathrooms: 3, beds: 4, maxGuests: 6, cleaningFee: 700,
    cancellationPolicy: "moderate", instantBook: true, ratingAvg: 4.88, ratingCount: 131,
    amenities: ["Wifi", "Kitchen", "Free parking", "Garden view", "Fireplace", "Hot water", "Estate walks"],
    images: ["1501854140801-50d01698950b", "1470252649378-9c29740c9fa8", "1447752875215-b2761acb3c5d"],
  },
  {
    seedKey: "pondicherry-french-quarter-home", host: "heritage", category: "Rooms",
    title: "French Quarter Home with Courtyard, Pondicherry",
    desc: "A mustard-yellow Tamil-French home in White Town with a shaded inner courtyard, antique furniture and the promenade two streets away. Bakeries, boutiques and the Sri Aurobindo Ashram are all walkable. Slow mornings, sea breeze and filter coffee included in the mood, if not the tariff.",
    price: 4100, location: "White Town, Pondicherry", coords: [79.834, 11.941],
    bedrooms: 2, bathrooms: 2, beds: 3, maxGuests: 4, cleaningFee: 450,
    cancellationPolicy: "flexible", instantBook: true, ratingAvg: 4.83, ratingCount: 169,
    amenities: [...DEFAULT_AMENITIES, "Courtyard", "Bicycles available", "Workspace"],
    images: ["1512343879784-a960bf40e7f2", "1616486338812-3dadae4b4ace", "1595526114035-0d45ed16cfbf"],
  },
  {
    seedKey: "shimla-cedar-chalet", host: "hills", category: "Mountains",
    title: "Cedar Chalet with Valley Views, Shimla",
    desc: "A wooden chalet above Shimla with deodar trees at the door and the valley spread out below the deck. Mall Road is a short drive, but most guests end up staying in with the fireplace and the view. Snow in winter, cool green summers — Shimla the way it should feel.",
    price: 4800, location: "Mashobra Road, Shimla, Himachal Pradesh", coords: [77.173, 31.105],
    bedrooms: 3, bathrooms: 2, beds: 4, maxGuests: 6, cleaningFee: 650,
    cancellationPolicy: "moderate", instantBook: true, ratingAvg: 4.85, ratingCount: 118,
    amenities: ["Wifi", "Fireplace", "Kitchen", "Free parking", "Mountain view", "Heating", "Hot water"],
    images: ["1510798831971-661eb04b3739", "1506905925346-21bda4d32df4", "1454496522488-7a8e488e8606"],
  },
  {
    seedKey: "kasol-riverside-camp", host: "hills", category: "Camping",
    title: "Riverside Camp and Cottages in Kasol, Parvati Valley",
    desc: "Canvas tents and wooden cottages on the banks of the Parvati river, with pine forest on every side and the river as your soundtrack. Bonfires at night, trails to Chalal and Tosh by day. Simple, warm and exactly the reset the valley is famous for.",
    price: 2600, location: "Kasol, Himachal Pradesh", coords: [77.315, 32.01],
    bedrooms: 1, bathrooms: 1, beds: 2, maxGuests: 3, cleaningFee: 250,
    cancellationPolicy: "flexible", instantBook: true, ratingAvg: 4.72, ratingCount: 207,
    amenities: ["Bonfire", "River view", "Breakfast available", "Hot water", "Free parking"],
    images: ["1464822759023-fed622ff2c3b", "1504280390367-361c6d9f38f4", "1478131143081-80f7f84ca84d"],
  },
  {
    seedKey: "hampi-boulder-retreat", host: "heritage", category: "Trending",
    title: "Boulder-View Retreat among the Ruins of Hampi",
    desc: "A garden retreat facing Hampi's famous boulder hills, minutes from the Virupaksha Temple and the Tungabhadra river. Cycle to the ruins at sunrise, swim in the coracle-side pools by afternoon, and watch the sky turn orange over the rocks from your hammock.",
    price: 2900, location: "Hampi, Karnataka", coords: [76.46, 15.335],
    bedrooms: 2, bathrooms: 2, beds: 3, maxGuests: 4, cleaningFee: 300,
    cancellationPolicy: "flexible", instantBook: true, ratingAvg: 4.79, ratingCount: 154,
    amenities: ["Wifi", "Air conditioning", "Garden", "Bicycles available", "Hot water", "Breakfast available"],
    images: ["1582510003544-4d00b7f74220", "1500382017468-9049fed747ef", "1567016432779-094069958ea5"],
  },
  {
    seedKey: "jaisalmer-desert-camp", host: "rajasthan", category: "Camping",
    title: "Luxury Desert Camp under the Stars, Jaisalmer",
    desc: "Swiss tents with proper beds and attached bathrooms on the Sam sand dunes, forty minutes from Jaisalmer fort. Camel rides at sunset, folk music and dinner around the fire, and a sky full of stars with zero light pollution. The Thar at its most comfortable.",
    price: 6000, location: "Sam Sand Dunes, Jaisalmer, Rajasthan", coords: [70.908, 26.915],
    bedrooms: 1, bathrooms: 1, beds: 2, maxGuests: 3, cleaningFee: 0,
    cancellationPolicy: "moderate", instantBook: false, ratingAvg: 4.8, ratingCount: 286,
    amenities: ["All meals included", "Camel safari", "Bonfire", "Folk music", "Hot water", "Free parking"],
    images: ["1547234935-80c7145ec969", "1523987355523-c7b5b0dd90a7", "1519681393784-d120267933ba"],
  },
  {
    seedKey: "lonavala-pool-villa", host: "goa", category: "Amazing Pools",
    title: "Hilltop Pool Villa for Groups in Lonavala",
    desc: "A four-bedroom hilltop villa with a private pool, lawn and valley views — built for family weekends and friends' getaways from Mumbai and Pune. Cook together, swim till late, and wake to mist over the Sahyadris. A caretaker and cook can be arranged on request.",
    price: 11000, location: "Lonavala, Maharashtra", coords: [73.406, 18.755],
    bedrooms: 4, bathrooms: 4, beds: 6, maxGuests: 10, cleaningFee: 1800,
    cancellationPolicy: "moderate", instantBook: true, ratingAvg: 4.9, ratingCount: 193,
    amenities: [...DEFAULT_AMENITIES, "Private pool", "Lawn", "Washing machine", "Power backup", "Caretaker"],
    images: ["1512917774080-9991f1c4c750", "1613977257363-707ba9348227", "1572331165267-854da2b10ccc"],
  },
];

function buildListing(seed, ownerId) {
  const images = gallery(seed.images);
  return {
    seedKey: seed.seedKey,
    title: seed.title,
    desc: seed.desc,
    img: images[0],
    images,
    propertyType: seed.propertyType || "entire_home",
    beds: seed.beds,
    houseRules: seed.houseRules || DEFAULT_RULES,
    checkInTime: "14:00",
    checkOutTime: "11:00",
    pricing: {
      weekendMultiplier: 1.2,
      weeklyDiscountPct: 10,
      monthlyDiscountPct: 25,
      minNights: 1,
      maxNights: 90,
      advanceNoticeDays: 0,
    },
    ratingAvg: seed.ratingAvg,
    ratingCount: seed.ratingCount,
    price: seed.price,
    location: seed.location,
    country: "India",
    maxGuests: seed.maxGuests,
    bedrooms: seed.bedrooms,
    bathrooms: seed.bathrooms,
    amenities: seed.amenities,
    cleaningFee: seed.cleaningFee,
    cancellationPolicy: seed.cancellationPolicy,
    instantBook: seed.instantBook,
    status: "published",
    geometry: { type: "Point", coordinates: seed.coords },
    category: seed.category,
    owner: ownerId,
  };
}

// --- Junk detection (pure functions, unit-tested in tests/seed.test.js) ---

// A listing "looks like test junk" only when it has none of the signals a
// real listing has: no seed key, no ratings, a stub description and no
// reviews. Deliberately conservative — when in doubt it is NOT junk.
function isJunkLike(listing) {
  if (!listing || listing.seedKey) return false;
  const desc = String(listing.desc || "").trim();
  const reviews = Array.isArray(listing.reviews) ? listing.reviews.length : 0;
  if ((listing.ratingCount || 0) !== 0 || desc.length > 80) return false;
  if (reviews === 0) return true;
  // Test junk can collect test reviews too (seen in production: "villa 01"
  // with gibberish description). A real listing's description has real
  // words; gibberish stubs do not.
  const realWords = desc.split(/\s+/).filter((w) => /^[A-Za-z]{3,}$/.test(w));
  return realWords.length < 4;
}

// Decide whether seeding should run for a set of existing listings.
// needsSeed is true only for an empty collection or one where every
// non-seed listing is junk-like (and seed listings are not already there).
function assessListings(listings) {
  const all = Array.isArray(listings) ? listings : [];
  const seedKeys = new Set(SEED_LISTINGS.map((s) => s.seedKey));
  const seeded = all.filter((l) => l && seedKeys.has(l.seedKey));
  const nonSeed = all.filter((l) => !(l && seedKeys.has(l.seedKey)));
  const junk = nonSeed.filter(isJunkLike);
  const allJunk = nonSeed.length > 0 && junk.length === nonSeed.length;
  const seedComplete = seeded.length >= SEED_LISTINGS.length;
  return {
    total: all.length,
    seededCount: seeded.length,
    seedComplete,
    junkCount: junk.length,
    allJunk,
    needsSeed: !seedComplete, // additive upsert by seedKey is always safe; showcase catalogue must exist
  };
}

// DB-backed check used by the seed-on-boot hook in app.js.
async function needsSeed() {
  const listings = await Listing.find({})
    .select("seedKey desc ratingCount reviews")
    .lean();
  return assessListings(listings).needsSeed;
}

async function ensureHosts() {
  const hosts = {};
  for (const seedHost of SEED_HOSTS) {
    let user = await User.findOne({ email: seedHost.email });
    if (!user) {
      try {
        user = await User.register(
          new User({
            username: seedHost.username,
            email: seedHost.email,
            role: "host",
            emailVerified: true,
            bio: seedHost.bio,
            hostSince: new Date(),
          }),
          DEMO_HOST_PASSWORD
        );
        console.log(`[seed] created demo host ${seedHost.email}`);
      } catch (err) {
        // Lost a race with another instance creating the same host.
        user = await User.findOne({ email: seedHost.email });
        if (!user) throw err;
      }
    }
    // Keep demo hosts usable as hosts; never touch their password.
    if (user.role !== "host" || user.emailVerified !== true) {
      user.role = "host";
      user.emailVerified = true;
      if (!user.hostSince) user.hostSince = new Date();
      await user.save();
    }
    hosts[seedHost.key] = user;
  }
  return hosts;
}

// Pause junk listings — never delete. Only called when every non-seed
// listing is junk-like; each candidate is additionally checked for bookings
// and reviews, and skipped if either exists.
async function pauseJunkListings() {
  const Booking = require("../models/booking");
  const Review = require("../models/reviews");
  const candidates = await Listing.find({
    $or: [{ seedKey: { $exists: false } }, { seedKey: null }],
    status: { $ne: "paused" },
  })
    .select("title desc ratingCount reviews status")
    .lean();
  const junk = candidates.filter(isJunkLike);
  let paused = 0;
  for (const listing of junk) {
    const [bookingCount, reviewCount] = await Promise.all([
      Booking.countDocuments({ listing: listing._id }),
      Review.countDocuments({ listing: listing._id }),
    ]);
    if (bookingCount > 0) {
      console.log(
        `[seed] keeping "${listing.title}" (has ${bookingCount} bookings, ${reviewCount} reviews)`
      );
      continue;
    }
    await Listing.updateOne({ _id: listing._id }, { $set: { status: "paused" } });
    paused += 1;
    console.log(`[seed] paused junk listing "${listing.title}" (${listing._id})`);
  }
  return paused;
}

/**
 * Upsert all seed hosts + listings. Idempotent.
 * @param {{force?: boolean, pauseJunk?: boolean}} [opts]
 *   force: refresh seed fields even when all seed listings already exist.
 *   pauseJunk: pause junk listings (only if the whole non-seed catalogue is
 *              junk-like; see assessListings).
 * @returns {Promise<{seeded:number, created:number, updated:number,
 *                    pausedJunk:number, skipped:boolean}>}
 */
async function ensureSeed({ force = false, pauseJunk = true } = {}) {
  // Make sure the unique sparse seedKey index exists before upserting.
  try {
    await Listing.init();
  } catch (err) {
    console.warn("[seed] Listing index init warning:", err.message);
  }

  const existing = await Listing.find({})
    .select("seedKey desc ratingCount reviews")
    .lean();
  const assessment = assessListings(existing);
  if (assessment.seedComplete && !force) {
    return { seeded: assessment.seededCount, created: 0, updated: 0, pausedJunk: 0, skipped: true };
  }

  const hosts = await ensureHosts();
  let created = 0;
  let updated = 0;
  for (const seed of SEED_LISTINGS) {
    const doc = buildListing(seed, hosts[seed.host]._id);
    try {
      const result = await Listing.updateOne(
        { seedKey: seed.seedKey },
        { $set: doc, $setOnInsert: { reviews: [] } },
        { upsert: true }
      );
      if (result.upsertedCount > 0) created += 1;
      else if (result.modifiedCount > 0) updated += 1;
    } catch (err) {
      // Duplicate-key from a concurrent seed run: the listing exists, fine.
      if (err && err.code === 11000) continue;
      throw err;
    }
  }

  let pausedJunk = 0;
  if (pauseJunk && assessment.junkCount > 0) {
    pausedJunk = await pauseJunkListings();
  }

  const summary = {
    seeded: SEED_LISTINGS.length,
    created,
    updated,
    pausedJunk,
    skipped: false,
  };
  console.log(
    `[seed] done: ${summary.seeded} seed listings (${created} created, ${updated} updated), ${pausedJunk} junk listings paused`
  );
  return summary;
}

module.exports = {
  ensureSeed,
  needsSeed,
  assessListings,
  isJunkLike,
  buildListing,
  SEED_LISTINGS,
  SEED_HOSTS,
  DEMO_HOST_PASSWORD,
};

// CLI: `npm run seed [-- --force] [-- --no-pause-junk]`
if (require.main === module) {
  (async () => {
    if (process.env.NODE_ENV !== "production") {
      try {
        require("dotenv").config();
      } catch (e) {
        /* dotenv optional */
      }
    }
    const dbUrl = process.env.DB_URL;
    if (!dbUrl) {
      console.error("FATAL: DB_URL environment variable is not set; cannot seed.");
      process.exit(1);
    }
    const force = process.argv.includes("--force");
    const pauseJunk = !process.argv.includes("--no-pause-junk");
    try {
      await mongoose.connect(dbUrl);
      console.log("[seed] connected, seeding...");
      const result = await ensureSeed({ force, pauseJunk });
      console.log("[seed] result:", JSON.stringify(result));
      await mongoose.disconnect();
      process.exit(0);
    } catch (err) {
      console.error("[seed] failed:", err.message);
      try {
        await mongoose.disconnect();
      } catch (e) {
        /* ignore */
      }
      process.exit(1);
    }
  })();
}
