const express = require("express");
// mergeParams is important because the ID is in the parent route
const router = express.Router({ mergeParams: true });
const wrapAsync = require("../utils/wrapAsync");
const { validateReview, isLoggedIn, isReviewAuthor } = require("../middlewares");

const reviewController = require("../controllers/reviews");

// REVIEW POST ROUTE
router.post(
  "/",
  isLoggedIn,
  validateReview,
  wrapAsync(reviewController.createReview)
);

// REVIEW DELETE ROUTE
router.post("/:reviewId/flag", isLoggedIn, wrapAsync(reviewController.flagReview));
router.delete(
  "/:reviewId",
  isLoggedIn,
  isReviewAuthor,
  wrapAsync(reviewController.destroyReview)
);

module.exports = router;
