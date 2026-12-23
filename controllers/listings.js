const list = require("../models/listing");
const Booking = require("../models/booking");
const { parseDate, overlaps } = require("../utils/booking");
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports.index = async (req, res) => {
  const { search, category, minPrice, maxPrice, guests, bedrooms, bathrooms, amenities,
    propertyType, instantBook, checkIn, checkOut, sort } = req.query;
  try {
    const q = { status: { $nin: ["paused", "flagged"] } };
    if (search) { const rx = new RegExp(esc(search), "i");
      q.$or = [{ title: rx }, { location: rx }, { country: rx }, { category: rx }]; }
    if (category) q.category = category;
    if (minPrice || maxPrice) { q.price = {};
      if (minPrice) q.price.$gte = Number(minPrice);
      if (maxPrice) q.price.$lte = Number(maxPrice); }
    if (guests) q.maxGuests = { $gte: Number(guests) };
    if (bedrooms) q.bedrooms = { $gte: Number(bedrooms) };
    if (bathrooms) q.bathrooms = { $gte: Number(bathrooms) };
    if (propertyType) q.propertyType = propertyType;
    if (instantBook === "true") q.instantBook = true;
    if (amenities) q.amenities = { $all: String(amenities).split(",").map(x=>x.trim()).filter(Boolean)
      .map(a => new RegExp("^" + esc(a) + "$", "i")) };
    const sortMap = { priceAsc:{price:1}, priceDesc:{price:-1}, newest:{createdAt:-1}, rating:{ratingAvg:-1,ratingCount:-1} };
    let listx = await list.find(q).sort(sortMap[sort] || {});
    const ci = parseDate(checkIn), co = parseDate(checkOut);
    if (ci && co && co > ci) {
      const booked = await Booking.find({ status: { $in: ["confirmed"] },
        checkIn: { $lt: co }, checkOut: { $gt: ci } }).select("listing").lean();
      const taken = new Set(booked.map(b => String(b.listing)));
      listx = listx.filter(l => !taken.has(String(l._id)) &&
        !(l.blockedDates||[]).some(b => overlaps(ci, co, new Date(b.start), new Date(b.end))));
    }
    res.render("./listing/index.ejs", { listx, filters: req.query,
      pageTitle: "Cozio — Vacation rentals, homes and stays",
      metaDescription: "Book vacation rentals and homes on Cozio. Search by city, dates, guests, price and amenities." });
  } catch (err) { console.log(err); res.redirect("/listings"); }
};

module.exports.renderNewForm = (req, res) => { res.render("./listing/new.ejs"); };

module.exports.showListing = async (req, res) => {
  const listx = await list.findById(req.params.id)
    .populate({ path: "reviews", match: { status: { $ne: "removed" } }, populate: { path: "author" } })
    .populate("owner");
  if (!listx || (listx.status === "flagged" && !(req.user && (req.user.isAdmin || String(listx.owner._id) === String(req.user._id))))) {
    req.flash("error", "Cannot find that listing!"); return res.redirect("/listings");
  }
  const bookings = await Booking.find({ listing: listx._id, status: "confirmed", checkOut: { $gte: new Date() } })
    .select("checkIn checkOut").lean();
  const gallery = (listx.images && listx.images.length) ? listx.images : (listx.img && listx.img.url ? [listx.img] : []);
  const desc = (listx.desc || "").slice(0, 160);
  res.render("./listing/show.ejs", { listx, gallery,
    unavailable: [...bookings.map(b=>({start:b.checkIn,end:b.checkOut,label:"Booked"})),
      ...(listx.blockedDates||[]).map(b=>({start:b.start,end:b.end,label:"Blocked"}))],
    pageTitle: `${listx.title} in ${listx.location} — Cozio`,
    metaDescription: desc, ogImage: gallery[0] ? gallery[0].url : "",
    canonicalPath: `/listings/${listx._id}` });
};

function cleanBody(body) {
  const b = { ...body };
  if (typeof b.amenities === "string") b.amenities = b.amenities.split(",").map(x=>x.trim()).filter(Boolean);
  b.instantBook = b.instantBook !== "false";
  if (b.pricing) for (const k of Object.keys(b.pricing)) b.pricing[k] = Number(b.pricing[k]);
  delete b.img; delete b.images;
  return b;
}
function filesOf(req) {
  const files = req.files && req.files.length ? req.files : (req.file ? [req.file] : []);
  return files.map(f => ({ url: f.path, filename: f.filename }));
}

module.exports.createListing = async (req, res) => {
  try {
    const address = req.body.listx.location;
    const url = `https://api.olamaps.io/places/v1/geocode?address=${encodeURIComponent(address)}&api_key=${process.env.MAP_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    const images = filesOf(req);
    if (!images.length) { req.flash("error", "Add at least one photo."); return res.redirect("/listings/new"); }
    const newList = new list(cleanBody(req.body.listx));
    newList.owner = req.user._id;
    newList.images = images; newList.img = images[0];
    if (data.status === "ok" && data.geocodingResults && data.geocodingResults.length > 0) {
      const loc = data.geocodingResults[0].geometry.location;
      newList.geometry = { type: "Point", coordinates: [loc.lng, loc.lat] };
    } else {
      req.flash("error", "Could not find location. Try a different address.");
      return res.redirect("/listings/new");
    }
    await newList.save();
    if (req.user.role === "guest") { req.user.role = "host"; req.user.hostSince = req.user.hostSince || new Date(); await req.user.save(); }
    req.flash("success", "New listing created!");
    res.redirect(`/listings/${newList._id}`);
  } catch (err) { console.log(err); req.flash("error", "Something went wrong."); res.redirect("/listings/new"); }
};

module.exports.renderEditForm = async (req, res) => {
  const listx = await list.findById(req.params.id);
  if (!listx) { req.flash("error", "Cannot find that listing!"); return res.redirect("/listings"); }
  res.render("./listing/edit.ejs", { listx });
};

module.exports.updateListing = async (req, res) => {
  const { id } = req.params;
  const Listing = await list.findByIdAndUpdate(id, cleanBody(req.body.listx), { new: true });
  const images = filesOf(req);
  if (images.length) {
    Listing.images = [...(Listing.images || []), ...images].slice(0, 12);
    Listing.img = Listing.images[0];
    await Listing.save();
  }
  req.flash("success", "Listing Updated!");
  res.redirect(`/listings/${id}`);
};

module.exports.destroyListing = async (req, res) => {
  await list.findByIdAndDelete(req.params.id);
  req.flash("success", "Listing Deleted!");
  res.redirect("/listings");
};
