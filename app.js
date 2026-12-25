if (process.env.NODE_ENV !== "production") {
  require("dotenv").config();
}
const express = require("express");
const app = express();
app.set("trust proxy", 1); // Vercel/Render sit behind a proxy (correct req.protocol)
const mongoose = require("mongoose");
const path = require("path");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");
const ExpressError = require("./utils/ExpressError");
const session = require("express-session");
const mongoStore = require("connect-mongo");
const flash = require("connect-flash");

const passport = require("passport");
const localStrategy = require("passport-local");
const User = require("./models/user");

const listingsRoutes = require("./routes/listing");
const reviewsRoutes = require("./routes/review");
const UserRoutes = require("./routes/user");
const bookingRoutes = require("./routes/booking");
const dashboardRoutes = require("./routes/dashboard");
const apiRoutes = require("./routes/api");
const messageRoutes = require("./routes/message");
const Listing = require("./models/listing");
const Notification = require("./models/notification");
const { ensureSeed, needsSeed } = require("./init/seed");
const { googleConfigured } = require("./utils/googleAuth");

const dbUrl = process.env.DB_URL;

// Fail fast with a clear message if the DB connection string is missing.
// (On Render this must be set under Dashboard -> Environment.)
if (!dbUrl) {
  console.error("FATAL: DB_URL environment variable is not set.");
}

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride("_method"));
app.use(express.static(path.join(__dirname, "public")));
app.use((req,res,next)=>{res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("X-Frame-Options","SAMEORIGIN");res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");next();});
app.engine("ejs", ejsMate);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

const store = new mongoStore({
  mongoUrl: dbUrl,
  ...(process.env.SECRET ? { crypto: { secret: process.env.SECRET } } : {}),
  touchAfter: 48 * 3600,
});

store.on("error", (err) => {
  console.log("ERROR In Mongo Session Store", err);
});

const sessionOptions = {
  store,
  secret: process.env.SECRET || "secretkey_x",
  resave: false,
  saveUninitialized: true,
  cookie: {
    expires: Date.now() + 1000 * 60 * 60 * 24 * 3,
    maxAge: 1000 * 60 * 60 * 24 * 3,
  },
  httpOnly: true,
};

app.use(session(sessionOptions));
app.use(flash());

app.use(passport.initialize());
app.use(passport.session());
passport.use(new localStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

// Cached connection for serverless (Vercel) reuse across invocations.
let mongoPromise = global.__cozioMongo;
if (!mongoPromise && dbUrl) {
  mongoPromise = mongoose.connect(dbUrl).then(() => console.log("connected"));
  global.__cozioMongo = mongoPromise;
}
if (mongoPromise) mongoPromise.catch((err)=>console.error("MongoDB connect error:", err.message));

// Seed-on-boot: once per process, after Mongo connects, populate demo
// listings ONLY when the catalogue is empty or all test junk (see
// init/seed.js assessListings). Never deletes anything; junk is paused.
// Disable with COZIO_SEED_ON_BOOT=false. Requests wait for it briefly on
// cold start so the home page never renders an empty catalogue, but a slow
// or failing seed can never hang or 500 the site.
let seedPromise = global.__cozioSeed;
function kickSeed() {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        if (process.env.COZIO_SEED_ON_BOOT === "false") return;
        if (await needsSeed()) {
          console.log("[seed] empty/junk catalogue detected, seeding demo listings...");
          await ensureSeed({ pauseJunk: true });
        }
      } catch (err) {
        console.error("[seed] seed-on-boot failed (site continues):", err.message);
      }
    })();
    global.__cozioSeed = seedPromise;
  }
  return seedPromise;
}
if (mongoPromise) mongoPromise.then(kickSeed).catch(() => {});
app.use(async (req,res,next)=>{ try{
  if(mongoPromise) {
    await mongoPromise;
    let timer;
    await Promise.race([
      kickSeed(),
      new Promise((resolve) => { timer = setTimeout(resolve, 10000); }),
    ]);
    clearTimeout(timer);
  }
  next();
}catch(err){ next(err); } });

app.use(async (req, res, next) => {
  res.locals.unreadCount = 0; res.locals.unreadMessages = 0;
  res.locals.pageTitle = "Cozio — Vacation rentals, homes and stays";
  res.locals.metaDescription = "Book vacation rentals and homes on Cozio.";
  res.locals.ogImage = ""; res.locals.canonicalPath = req.path;
  if (req.user) { try {
    res.locals.unreadCount = await Notification.countDocuments({ user: req.user._id, read: false });
    res.locals.unreadMessages = await require("./controllers/messages").unreadCount(req.user._id);
  } catch(e) {} }
  res.locals.success = req.flash("success");
  res.locals.error = req.flash("error");
  res.locals.currentUser = req.user;
  res.locals.googleAuthEnabled = googleConfigured();
  next();
});

// Health check for Render / UptimeRobot - no DB needed
app.get("/health", (req, res) => {
  res.status(200).send("OK");
});

// Home page data for views/home.ejs:
//   featured: array (max 8) of lean Listing docs, published only
//             (paused/flagged excluded), best rated first. Each has _id,
//             title, desc, img{url,filename}, images[{url,filename}],
//             price (INR/night), location, country, category, ratingAvg,
//             ratingCount, bedrooms, bathrooms, maxGuests, instantBook, ...
//   stats:    { listingCount, hostCount, cityCount } (numbers, 0 on error)
//   listingCount: same as stats.listingCount, for convenience.
// On any DB error featured=[] and stats are 0 — home must never 500.
app.get("/", async (req, res) => {
  let featured = [];
  const stats = { listingCount: 0, hostCount: 0, cityCount: 0 };
  try {
    const published = { status: { $nin: ["paused", "flagged"] } };
    const [featuredDocs, listingCount, hostCount, cities] = await Promise.all([
      Listing.find(published)
        .sort({ ratingAvg: -1, ratingCount: -1 })
        .limit(8)
        .lean(),
      Listing.countDocuments(published),
      User.countDocuments({ role: "host" }),
      Listing.distinct("location", published),
    ]);
    featured = featuredDocs;
    stats.listingCount = listingCount;
    stats.hostCount = hostCount;
    stats.cityCount = cities.filter(Boolean).length;
  } catch (err) {
    console.error("home featured listings failed:", err.message);
  }
  res.render("home.ejs", {
    featured,
    stats,
    listingCount: stats.listingCount,
    pageTitle: "Cozio — Vacation rentals, homes and stays",
    metaDescription: "Book vacation rentals, homes and unique stays on Cozio with instant booking, secure payments and host dashboards.",
  });
});
app.get("/robots.txt", (req, res) => {
  res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /host\nDisallow: /bookings\nDisallow: /messages\nSitemap: ${req.protocol}://${req.get("host")}/sitemap.xml\n`);
});
app.get("/sitemap.xml", async (req, res) => {
  const base = `${req.protocol}://${req.get("host")}`;
  let listings = [];
  try { listings = await Listing.find({ status: { $nin: ["paused","flagged"] } }).select("_id updatedAt").limit(500).lean(); } catch(e) {}
  const urls = ["/", "/listings", ...listings.map(l => `/listings/${l._id}`)];
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` +
    urls.map(u => `<url><loc>${base}${u}</loc></url>`).join("") + `</urlset>`);
});

app.use("/api/v1", apiRoutes);
app.use("/bookings", bookingRoutes);
app.use("/messages", messageRoutes);
app.use("/", dashboardRoutes);
app.use("/listings", listingsRoutes);
app.use("/listings/:id/reviews", reviewsRoutes);
app.use("/", UserRoutes);

// 404 ROUTE HANDLER
app.all(/(.*)/, (req, res, next) => {
  next(new ExpressError(404, "Page Not Found"));
});

// Error Handler
app.use((err, req, res, next) => {
  let { statusCode = 500, message = "Something went wrong!" } = err;
  res.status(statusCode).render("./listing/error.ejs", { message });
});

// Render assigns the port via process.env.PORT - never hardcode it.
if (require.main === module) {
  const PORT = process.env.PORT || 8080;
  app.listen(PORT, () => console.log(`listening at port ${PORT}`));
}
module.exports = app;
