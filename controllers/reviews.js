const list = require("../models/listing");
const Review = require("../models/reviews");
const Booking = require("../models/booking");

async function refreshRating(listingId) {
  const rows = await Review.find({ listing: listingId, kind: "guest_to_host", status: "published" }).select("rating").lean();
  const count = rows.length;
  const avg = count ? Math.round((rows.reduce((a,r)=>a+(r.rating||0),0)/count)*10)/10 : 0;
  await list.findByIdAndUpdate(listingId, { ratingAvg: avg, ratingCount: count });
}
module.exports.refreshRating = refreshRating;

module.exports.createReview = async (req, res) => {
  const listx = await list.findById(req.params.id);
  const stayed = await Booking.findOne({ listing: listx._id, guest: req.user._id,
    status: { $in: ['confirmed','completed'] }, checkOut: { $lte: new Date() } }).sort({ checkOut: -1 });
  if (!stayed && !req.user.isAdmin) { req.flash('error', 'You can review after completing a stay here.'); return res.redirect(`/listings/${listx._id}`); }
  if (stayed && await Review.findOne({ booking: stayed._id, kind: 'guest_to_host' })) {
    req.flash('error', 'You already reviewed this stay.'); return res.redirect(`/listings/${listx._id}`); }
  const cats = (req.body.review && req.body.review.categories) || {};
  const categories = {};
  for (const k of ['cleanliness','accuracy','communication','location','value'])
    if (cats[k]) categories[k] = Number(cats[k]);
  const newReview = new Review({ rating: Number(req.body.review.rating), comment: req.body.review.comment,
    categories, kind: 'guest_to_host', booking: stayed ? stayed._id : undefined,
    listing: listx._id, subject: listx.owner, author: req.user._id });
  listx.reviews.push(newReview);
  await newReview.save(); await listx.save();
  await refreshRating(listx._id);
  req.flash("success", "Review saved!");
  res.redirect(`/listings/${listx._id}`);
};

module.exports.destroyReview = async (req, res) => {
  const { id, reviewId } = req.params;
  await list.findByIdAndUpdate(id, { $pull: { reviews: reviewId } });
  await Review.findByIdAndDelete(reviewId);
  await refreshRating(id);
  req.flash("success", "Review Deleted!");
  res.redirect(`/listings/${id}`);
};

module.exports.flagReview = async (req, res) => {
  await Review.findByIdAndUpdate(req.params.reviewId, { status: 'flagged' });
  req.flash("success", "Review reported for moderation.");
  res.redirect(`/listings/${req.params.id}`);
};
