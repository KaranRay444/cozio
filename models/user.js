const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const passportLocalMongoose = require("passport-local-mongoose");
const userSchema = new Schema({
  email: { type: String, required: true, lowercase: true, trim: true },
  role: { type: String, enum: ["guest", "host", "admin"], default: "guest", index: true },
  status: { type: String, enum: ["active", "suspended"], default: "active" },
  phone: String,
  name: String, // display name (from Google sign-in, when available)
  // Google account subject id ("sub"), set when the user signs in with
  // Google. Sparse+unique: many accounts have none, none share one.
  googleId: { type: String, unique: true, sparse: true, index: true },
  wishlist: [{ type: Schema.Types.ObjectId, ref: "Listing" }],
  wishlistCollections: [{ name: String, listings: [{ type: Schema.Types.ObjectId, ref: "Listing" }] }],
  bio: String, avatarUrl: String, languages: String,
  identityVerified: { type: Boolean, default: false },
  hostSince: Date,
  payout: { upiId: String, accountName: String },
  // Email OTP verification. Legacy accounts have emailVerified undefined
  // and are treated as verified; new signups set it false until OTP passes.
  emailVerified: { type: Boolean },
  emailOtpHash: String,
  emailOtpExpires: Date,
  emailOtpAttempts: { type: Number, default: 0 },
  emailOtpLastSentAt: Date,
  emailOtpResends: [{ type: Date }],
  resetOtpHash: String,
  resetOtpExpires: Date,
  resetOtpAttempts: { type: Number, default: 0 },
  resetOtpLastSentAt: Date,
}, { timestamps: true });
userSchema.plugin(passportLocalMongoose.default);
userSchema.virtual("isAdmin").get(function () {
  const admins = (process.env.ADMIN_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  return this.role === "admin" || admins.includes((this.email || "").toLowerCase());
});
module.exports = mongoose.model("User", userSchema);
