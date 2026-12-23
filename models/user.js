const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const passportLocalMongoose = require("passport-local-mongoose");
const userSchema = new Schema({
  email: { type: String, required: true, lowercase: true, trim: true },
  role: { type: String, enum: ["guest", "host", "admin"], default: "guest", index: true },
  status: { type: String, enum: ["active", "suspended"], default: "active" },
  phone: String,
  wishlist: [{ type: Schema.Types.ObjectId, ref: "Listing" }],
}, { timestamps: true });
userSchema.plugin(passportLocalMongoose.default);
userSchema.virtual("isAdmin").get(function () {
  const admins = (process.env.ADMIN_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  return this.role === "admin" || admins.includes((this.email || "").toLowerCase());
});
module.exports = mongoose.model("User", userSchema);
