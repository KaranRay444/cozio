const crypto = require('crypto');
const Listing = require('../models/listing');
const Booking = require('../models/booking');
const { parseDate, quote, refundFor, code, stayRuleError } = require('../utils/booking');
const Coupon = require('../models/coupon');
const { notify } = require('../utils/notify');

async function conflicting(listingId, checkIn, checkOut, excludeId) {
  const q = { listing: listingId, checkIn: { $lt: checkOut }, checkOut: { $gt: checkIn },
    $or: [{ status: 'confirmed' }, { status: 'pending', holdExpiresAt: { $gt: new Date() } }] };
  if (excludeId) q._id = { $ne: excludeId };
  return Booking.findOne(q);
}
async function loadBooking(req) {
  const b = await Booking.findById(req.params.id).populate('listing guest host');
  if (!b) return null;
  const uid = String(req.user._id);
  if (!req.user.isAdmin && uid !== String(b.guest._id) && uid !== String(b.host._id)) return 'forbidden';
  return b;
}

module.exports.create = async (req, res) => {
  const listing = await Listing.findById(req.params.id).populate('owner');
  if (!listing || listing.status === 'paused') { req.flash('error','Listing is not available.'); return res.redirect('/listings'); }
  if (String(listing.owner._id) === String(req.user._id)) { req.flash('error','You cannot book your own listing.'); return res.redirect(`/listings/${listing._id}`); }
  const checkIn = parseDate(req.body.checkIn), checkOut = parseDate(req.body.checkOut);
  const guests = Number(req.body.guests || 1);
  const today = parseDate(new Date());
  if (!checkIn || !checkOut || checkIn < today || checkOut <= checkIn) { req.flash('error','Choose valid future dates.'); return res.redirect(`/listings/${listing._id}`); }
  if (guests > (listing.maxGuests || 4)) { req.flash('error',`This place allows up to ${listing.maxGuests} guests.`); return res.redirect(`/listings/${listing._id}`); }
  if (await conflicting(listing._id, checkIn, checkOut)) { req.flash('error','Those dates are already booked. Pick different dates.'); return res.redirect(`/listings/${listing._id}`); }
  const ruleErr = stayRuleError(listing, checkIn, checkOut);
  if (ruleErr) { req.flash('error', ruleErr); return res.redirect(`/listings/${listing._id}`); }
  let coupon = null;
  if (req.body.couponCode) {
    coupon = await Coupon.findOne({ code: String(req.body.couponCode).trim().toUpperCase() });
    const base = quote(listing, checkIn, checkOut, guests);
    const err = !coupon ? 'Invalid coupon code.' : coupon.isUsable(base.subtotal);
    if (err) { req.flash('error', err); return res.redirect(`/listings/${listing._id}`); }
  }
  const q = quote(listing, checkIn, checkOut, guests, coupon);
  const booking = await Booking.create({ listing: listing._id, guest: req.user._id, host: listing.owner._id,
    checkIn, checkOut, ...q, specialRequests: req.body.specialRequests || '',
    cancellationPolicy: listing.cancellationPolicy || 'moderate',
    status: listing.instantBook === false ? 'pending' : 'pending',
    holdExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
    confirmationCode: code('CZ'), invoiceNumber: code('INV') });
  await notify(listing.owner, 'New booking request', `${req.user.username} requested ${listing.title} (${booking.confirmationCode}).`, `/host/bookings`);
  req.flash('success', listing.instantBook === false ? 'Request sent. Complete payment after host approval.' : 'Dates held for 30 minutes. Complete payment to confirm.');
  res.redirect(`/bookings/${booking._id}`);
};

async function completePastStays() {
  try { await Booking.updateMany({ status: 'confirmed', checkOut: { $lt: new Date() } }, { $set: { status: 'completed' } }); } catch(e) {}
}
module.exports.completePastStays = completePastStays;
module.exports.myTrips = async (req, res) => {
  await completePastStays();
  const bookings = await Booking.find({ guest: req.user._id }).populate('listing host').sort({ checkIn: -1 });
  res.render('bookings/index.ejs', { bookings, title: 'My trips' });
};
module.exports.show = async (req, res) => {
  const b = await loadBooking(req);
  if (!b || b === 'forbidden') { req.flash('error','Booking not found.'); return res.redirect('/bookings'); }
  const razorpayKey = process.env.RAZORPAY_KEY_ID || '';
  const upiId = process.env.UPI_ID || '';
  const upiLink = upiId ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=Cozio&am=${b.total}&cu=INR&tn=${encodeURIComponent(b.confirmationCode)}` : '';
  res.render('bookings/show.ejs', { booking: b, razorpayKey, upiLink });
};
module.exports.invoice = async (req, res) => {
  const b = await loadBooking(req);
  if (!b || b === 'forbidden') { req.flash('error','Invoice not found.'); return res.redirect('/bookings'); }
  res.render('bookings/invoice.ejs', { booking: b });
};
module.exports.cancel = async (req, res) => {
  const b = await loadBooking(req);
  if (!b || b === 'forbidden') return res.redirect('/bookings');
  if (['cancelled','completed','rejected'].includes(b.status)) { req.flash('error','This booking cannot be cancelled.'); return res.redirect(`/bookings/${b._id}`); }
  const refund = refundFor(b);
  b.status = 'cancelled'; b.cancelledAt = new Date(); b.cancelledBy = req.user._id; b.refundAmount = refund;
  if (b.paymentStatus === 'paid') b.paymentStatus = refund >= b.total ? 'refunded' : refund > 0 ? 'partially_refunded' : 'paid';
  b.payoutStatus = 'not_applicable';
  await b.save();
  const other = String(req.user._id) === String(b.guest._id) ? b.host : b.guest;
  await notify(other, 'Booking cancelled', `${b.confirmationCode} was cancelled. Refund: Rs ${refund}.`, `/bookings/${b._id}`);
  req.flash('success', refund ? `Cancelled. Refund of Rs ${refund.toLocaleString('en-IN')} will be processed to the original payment method.` : 'Booking cancelled.');
  res.redirect(`/bookings/${b._id}`);
};
// Payment: Razorpay when keys configured, otherwise built-in test checkout (no real money).
module.exports.createOrder = async (req, res) => {
  const b = await loadBooking(req);
  if (!b || b === 'forbidden') return res.status(404).json({ error: 'Not found' });
  if (b.paymentStatus === 'paid') return res.status(400).json({ error: 'Already paid' });
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return res.json({ testMode: true, amount: b.total * 100 });
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const r = await fetch('https://api.razorpay.com/v1/orders', { method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: b.total * 100, currency: 'INR', receipt: b.confirmationCode }) });
  const data = await r.json();
  if (!r.ok) return res.status(502).json({ error: 'Payment gateway error' });
  b.paymentOrderId = data.id; b.paymentProvider = 'razorpay'; await b.save();
  res.json({ orderId: data.id, amount: data.amount, key: process.env.RAZORPAY_KEY_ID });
};
async function markPaid(b, provider, paymentId) {
  // Re-check availability at payment time to avoid double booking.
  if (await conflicting(b.listing._id, b.checkIn, b.checkOut, b._id)) throw new Error('Dates were just booked by someone else.');
  b.paymentStatus = 'paid'; b.paymentProvider = provider; b.paymentId = paymentId; b.paidAt = new Date();
  b.status = b.listing.instantBook === false && b.status === 'pending' ? 'pending' : 'confirmed';
  if (b.couponCode && !b.couponCounted) { b.couponCounted = true;
    await Coupon.updateOne({ code: b.couponCode }, { $inc: { usedCount: 1 } }); }
  b.holdExpiresAt = undefined;
  await b.save();
  await notify(b.guest, 'Booking confirmed', `Your stay at ${b.listing.title} is confirmed. Code: ${b.confirmationCode}.`, `/bookings/${b._id}`);
  await notify(b.host, 'Booking paid', `${b.confirmationCode} is paid. Payout Rs ${b.hostPayout}.`, `/host/bookings`);
}
module.exports.verifyPayment = async (req, res) => {
  const b = await loadBooking(req);
  if (!b || b === 'forbidden') return res.status(404).json({ error: 'Not found' });
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, test } = req.body;
  try {
    if (test && !process.env.RAZORPAY_KEY_ID) {
      await markPaid(b, 'test', 'test_' + Date.now());
    } else {
      const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
        .update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
      if (expected !== razorpay_signature) return res.status(400).json({ error: 'Invalid payment signature' });
      await markPaid(b, 'razorpay', razorpay_payment_id);
    }
    res.json({ ok: true, status: b.status });
  } catch (e) { res.status(409).json({ error: e.message }); }
};
module.exports.conflicting = conflicting;

module.exports.hostReviewGuest = async (req, res) => {
  const Review = require('../models/reviews');
  const b = await Booking.findOne({ _id: req.params.id, host: req.user._id }).populate('guest listing');
  if (!b) { req.flash('error','Booking not found.'); return res.redirect('/host/bookings'); }
  if (!(b.status === 'completed' || (b.status === 'confirmed' && b.checkOut <= new Date()))) {
    req.flash('error','You can review the guest after the stay ends.'); return res.redirect('/host/bookings'); }
  const exists = await Review.findOne({ booking: b._id, kind: 'host_to_guest' });
  if (exists) { req.flash('error','You already reviewed this guest for this stay.'); return res.redirect('/host/bookings'); }
  await Review.create({ rating: Number(req.body.rating), comment: req.body.comment,
    kind: 'host_to_guest', booking: b._id, listing: b.listing._id, subject: b.guest._id, author: req.user._id });
  await notify(b.guest, 'Your host reviewed you', `Your stay (${b.confirmationCode}) received a host review.`, '/bookings');
  req.flash('success','Guest review saved.');
  res.redirect('/host/bookings');
};
