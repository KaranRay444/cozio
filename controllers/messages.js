const Listing = require('../models/listing');
const { Conversation, Message } = require('../models/message');
const { notify } = require('../utils/notify');

function isParty(c, user) {
  const uid = String(user._id);
  return user.isAdmin || uid === String(c.guest._id || c.guest) || uid === String(c.host._id || c.host);
}
module.exports.inbox = async (req, res) => {
  const convs = await Conversation.find({ $or: [{ guest: req.user._id }, { host: req.user._id }] })
    .populate('listing guest host').sort({ lastMessageAt: -1 }).lean();
  for (const c of convs) {
    c.unread = await Message.countDocuments({ conversation: c._id, sender: { $ne: req.user._id }, readBy: { $ne: req.user._id } });
  }
  res.render('messages/index.ejs', { convs });
};
module.exports.start = async (req, res) => {
  const listing = await Listing.findById(req.params.listingId).populate('owner');
  if (!listing) { req.flash('error','Listing not found.'); return res.redirect('/listings'); }
  if (String(listing.owner._id) === String(req.user._id)) { req.flash('error','This is your listing.'); return res.redirect(`/listings/${listing._id}`); }
  let conv = await Conversation.findOne({ listing: listing._id, guest: req.user._id, host: listing.owner._id });
  if (!conv) conv = await Conversation.create({ listing: listing._id, guest: req.user._id, host: listing.owner._id });
  res.redirect(`/messages/${conv._id}`);
};
module.exports.show = async (req, res) => {
  const conv = await Conversation.findById(req.params.id).populate('listing guest host');
  if (!conv || !isParty(conv, req.user)) { req.flash('error','Conversation not found.'); return res.redirect('/messages'); }
  const messages = await Message.find({ conversation: conv._id }).populate('sender').sort({ createdAt: 1 });
  await Message.updateMany({ conversation: conv._id, sender: { $ne: req.user._id } }, { $addToSet: { readBy: req.user._id } });
  res.render('messages/show.ejs', { conv, messages });
};
module.exports.send = async (req, res) => {
  const conv = await Conversation.findById(req.params.id).populate('listing guest host');
  if (!conv || !isParty(conv, req.user)) { req.flash('error','Conversation not found.'); return res.redirect('/messages'); }
  const body = String(req.body.body || '').trim().slice(0, 2000);
  if (!body) return res.redirect(`/messages/${conv._id}`);
  await Message.create({ conversation: conv._id, sender: req.user._id, body, readBy: [req.user._id] });
  conv.lastMessageAt = new Date(); conv.lastMessagePreview = body.slice(0, 120); await conv.save();
  const other = String(req.user._id) === String(conv.guest._id) ? conv.host : conv.guest;
  await notify(other, 'New message on Cozio', `${req.user.username}: ${body.slice(0,80)}`, `/messages/${conv._id}`);
  res.redirect(`/messages/${conv._id}`);
};
module.exports.unreadCount = async (userId) => {
  const convs = await Conversation.find({ $or: [{ guest: userId }, { host: userId }] }).select('_id').lean();
  if (!convs.length) return 0;
  return Message.countDocuments({ conversation: { $in: convs.map(c=>c._id) },
    sender: { $ne: userId }, readBy: { $ne: userId } });
};
