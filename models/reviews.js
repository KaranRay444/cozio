const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const reviewSchema = new Schema({
  comment: String,
  rating: { type: Number, min: 1, max: 5 },
  categories: {
    cleanliness: { type: Number, min: 1, max: 5 },
    accuracy: { type: Number, min: 1, max: 5 },
    communication: { type: Number, min: 1, max: 5 },
    location: { type: Number, min: 1, max: 5 },
    value: { type: Number, min: 1, max: 5 },
  },
  kind: { type: String, enum: ["guest_to_host","host_to_guest"], default: "guest_to_host" },
  status: { type: String, enum: ["published","flagged","removed"], default: "published", index: true },
  booking: { type: Schema.Types.ObjectId, ref: "Booking", index: true },
  listing: { type: Schema.Types.ObjectId, ref: "Listing", index: true },
  subject: { type: Schema.Types.ObjectId, ref: "User" },
  hostReply: String,
  createdAt: { type: Date, default: Date.now },
  author: { type: Schema.Types.ObjectId, ref: "User" },
});
reviewSchema.index({ booking: 1, kind: 1 }, { unique: true, sparse: true });
module.exports = mongoose.model("review", reviewSchema);
