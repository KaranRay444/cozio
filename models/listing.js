const mongoose = require("mongoose");
const review = require("./reviews.js");
const Schema = mongoose.Schema;

const listSchema = new Schema({
  // Set only on seeded demo listings (init/seed.js); unique+sparse so
  // re-running the seed upserts instead of duplicating. Real listings
  // simply don't have this field.
  seedKey: { type: String, unique: true, sparse: true },
  title: {
    type: String,
    required: true,
  },
  desc: String,
  img: {
    url: String,
    filename: String,
  },
  images: [{ url: String, filename: String }],
  propertyType: { type: String, enum: ["entire_home","private_room","shared_room","hotel_room"], default: "entire_home" },
  beds: { type: Number, default: 1, min: 0 },
  houseRules: String,
  checkInTime: { type: String, default: "14:00" },
  checkOutTime: { type: String, default: "11:00" },
  blockedDates: [{ start: Date, end: Date, reason: String }],
  pricing: {
    weekendMultiplier: { type: Number, default: 1, min: 0.5, max: 3 },
    weeklyDiscountPct: { type: Number, default: 0, min: 0, max: 90 },
    monthlyDiscountPct: { type: Number, default: 0, min: 0, max: 90 },
    minNights: { type: Number, default: 1, min: 1, max: 365 },
    maxNights: { type: Number, default: 365, min: 1, max: 365 },
    advanceNoticeDays: { type: Number, default: 0, min: 0, max: 365 },
  },
  ratingAvg: { type: Number, default: 0 },
  ratingCount: { type: Number, default: 0 },
  price: {
    type: Number,
    required: true,
  },
  location: String,
  country: String,
  maxGuests: { type: Number, default: 4, min: 1 },
  bedrooms: { type: Number, default: 1, min: 0 },
  bathrooms: { type: Number, default: 1, min: 0 },
  amenities: [{ type: String }],
  cleaningFee: { type: Number, default: 0, min: 0 },
  cancellationPolicy: { type: String, enum: ["flexible", "moderate", "strict"], default: "moderate" },
  instantBook: { type: Boolean, default: true },
  status: { type: String, enum: ["published", "paused", "flagged"], default: "published", index: true },
  geometry: {
    type: {
      type: String,
      enum: ["Point"],
      required: true,
    },
    coordinates: {
      type: [Number],
      required: true,
    },
  },
  category: {
    type: String,
    enum: [
      "Trending",
      "Rooms",
      "Iconic Cities",
      "Mountains",
      "Castles",
      "Amazing Pools",
      "Camping",
      "Farms",
      "Arctic",
      "Domes",
      "Boats",
    ],
    required: true,
  },
  reviews: [
    {
      type: Schema.Types.ObjectId,
      ref: "review",
    },
  ],
  owner: {
    type: Schema.Types.ObjectId,
    ref: "User",
  },
}, { timestamps: true });

listSchema.post("findOneAndDelete", async (list) => {
  if (list) {
    await review.deleteMany({ _id: { $in: list.reviews } });
  }
});

const Listing = mongoose.model("Listing", listSchema);

module.exports = Listing;
