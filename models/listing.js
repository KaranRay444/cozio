const mongoose = require("mongoose");
const review = require("./reviews.js");
const Schema = mongoose.Schema;

const listSchema = new Schema({
  title: {
    type: String,
    required: true,
  },
  desc: String,
  img: {
    url: String,
    filename: String,
  },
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
  status: { type: String, enum: ["published", "paused"], default: "published", index: true },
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
