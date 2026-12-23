const Listing = require("./models/listing"); 
const Review = require("./models/reviews");
const { listingSchema, reviewSchema } = require("./schema.js");
const ExpressError = require("./utils/ExpressError");


module.exports.isLoggedIn = (req, res, next) => {       
  if (!req.isAuthenticated()) {
    req.session.redirectUrl = req.originalUrl;
    // console.log(req.user);
    req.flash("error", "You must be signed in first!");
    return res.redirect("/login");
  }
  next();
};

module.exports.saveRedirectUrl = (req, res, next) => {
  if (req.session.redirectUrl) {
    res.locals.redirectUrl = req.session.redirectUrl;
    delete req.session.redirectUrl;
  }
  next();
};

//authorization middleware
module.exports.isOwner = async (req, res, next) => {
  const { id } = req.params;  
  const listing = await Listing.findById(id);
  if (!listing.owner.equals(res.locals.currentUser._id)) {
    req.flash("error", "You do not have permission to do that!");
    return res.redirect(`/listings/${id}`);
  }
  next();
};
//review authorization middleware
module.exports.isReviewAuthor = async (req, res, next) => {
  const { reviewId, id } = req.params;
  let review = await Review.findById(reviewId);
  if (!review.author.equals(res.locals.currentUser._id)) {
    req.flash("error", "You do not have permission to do that!");
    return res.redirect(`/listings/${id}`);
  }
  next();
};
//validation listing function
module.exports.validateListing = (req, res, next) => {
  let { error } = listingSchema.validate(req.body);
  if (error) {
    let msg = error.details.map((el) => el.message).join(",");
    throw new ExpressError(400, msg);
  } else {
    next();
  }
};
//review validation function
module.exports.validateReview = (req, res, next) => {
  let { error } = reviewSchema.validate(req.body);
  if (error) {
    let msg = error.details.map((el) => el.message).join(",");
    throw new ExpressError(400, msg);
  } else {
    next();
  }
};

module.exports.isAdmin = (req, res, next) => {
  if (!req.user || !req.user.isAdmin) { req.flash("error", "Admin access only."); return res.redirect("/listings"); }
  next();
};
module.exports.requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.redirect("/login");
  if (req.user.isAdmin || roles.includes(req.user.role)) return next();
  req.flash("error", "You do not have permission to do that!");
  return res.redirect("/listings");
};
module.exports.notSuspended = (req, res, next) => {
  if (req.user && req.user.status === "suspended") { req.flash("error", "Your account is suspended. Contact support."); return res.redirect("/listings"); }
  next();
};
