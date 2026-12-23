const Listing=require('../models/listing');const Booking=require('../models/booking');
const User=require('../models/user');const Notification=require('../models/notification');
const {notify}=require('../utils/notify');
const Coupon=require('../models/coupon');const Review=require('../models/reviews');
const {parseDate}=require('../utils/booking');
const sum=(arr,f)=>arr.reduce((a,x)=>a+(f(x)||0),0);

module.exports.hostDashboard=async(req,res)=>{
 const listings=await Listing.find({owner:req.user._id}).sort({createdAt:-1});
 const bookings=await Booking.find({host:req.user._id}).populate('listing guest').sort({checkIn:-1});
 const paid=bookings.filter(b=>b.paymentStatus==='paid'&&b.status!=='cancelled');
 res.render('host/dashboard.ejs',{listings,bookings,
  stats:{listings:listings.length,bookings:bookings.length,
   pending:bookings.filter(b=>b.status==='pending').length,
   earnings:sum(paid,b=>b.hostPayout),upcoming:bookings.filter(b=>b.status==='confirmed'&&b.checkOut>new Date()).length}});
};
module.exports.hostBookings=async(req,res)=>{
 const bookings=await Booking.find({host:req.user._id}).populate('listing guest').sort({createdAt:-1});
 res.render('host/bookings.ejs',{bookings});
};
module.exports.hostDecision=async(req,res)=>{
 const b=await Booking.findOne({_id:req.params.id,host:req.user._id}).populate('listing guest');
 if(!b){req.flash('error','Booking not found.');return res.redirect('/host/bookings')}
 if(req.params.action==='approve'){b.status=b.paymentStatus==='paid'?'confirmed':'pending';b.holdExpiresAt=new Date(Date.now()+24*3600*1000);await b.save();
  await notify(b.guest,'Host approved your request',`${b.confirmationCode} approved. Complete payment to confirm.`,`/bookings/${b._id}`);req.flash('success','Booking approved.');}
 else{b.status='rejected';if(b.paymentStatus==='paid'){b.paymentStatus='refunded';b.refundAmount=b.total}await b.save();
  await notify(b.guest,'Host declined your request',`${b.confirmationCode} was declined.`,`/bookings/${b._id}`);req.flash('success','Booking declined.');}
 res.redirect('/host/bookings');
};
module.exports.becomeHost=async(req,res)=>{
 if(req.user.role==='guest'){req.user.role='host';await req.user.save()}
 req.flash('success','You are now a host. Create your first listing.');
 res.redirect('/listings/new');
};
module.exports.adminDashboard=async(req,res)=>{
 try{await Booking.updateMany({status:'confirmed',checkOut:{$lt:new Date()}},{$set:{status:'completed'}})}catch(e){}
 const [users,listings,bookings,coupons,flaggedReviews]=await Promise.all([
  User.find().sort({createdAt:-1}).limit(100),Listing.find().populate('owner').sort({createdAt:-1}).limit(100),
  Booking.find().populate('listing guest host').sort({createdAt:-1}).limit(100),
  Coupon.find().sort({createdAt:-1}),
  Review.find({status:'flagged'}).populate('author listing').sort({createdAt:-1}).limit(50)]);
 const paid=bookings.filter(b=>b.paymentStatus==='paid');
 res.render('admin/dashboard.ejs',{users,listings,bookings,coupons,flaggedReviews,stats:{
  users:users.length,hosts:users.filter(u=>u.role==='host').length,listings:listings.length,
  bookings:bookings.length,revenue:sum(paid,b=>b.total),platformFees:sum(paid,b=>b.serviceFee+b.hostFee),
  payoutsDue:sum(paid.filter(b=>b.payoutStatus==='pending'&&b.status!=='cancelled'),b=>b.hostPayout)}});
};
module.exports.adminUser=async(req,res)=>{
 const u=await User.findById(req.params.id);if(!u)return res.redirect('/admin');
 if(['guest','host','admin'].includes(req.body.role))u.role=req.body.role;
 if(['active','suspended'].includes(req.body.status))u.status=req.body.status;
 await u.save();req.flash('success','User updated.');res.redirect('/admin');
};
module.exports.adminListing=async(req,res)=>{
 const l=await Listing.findById(req.params.id);if(!l)return res.redirect('/admin');
 if(['published','paused','flagged'].includes(req.body.status))l.status=req.body.status;
 await l.save();req.flash('success','Listing updated.');res.redirect('/admin');
};
module.exports.adminPayout=async(req,res)=>{
 const b=await Booking.findById(req.params.id);if(b){b.payoutStatus='paid';await b.save()}
 req.flash('success','Payout marked paid.');res.redirect('/admin');
};
module.exports.notifications=async(req,res)=>{
 const items=await Notification.find({user:req.user._id}).sort({createdAt:-1}).limit(50);
 await Notification.updateMany({user:req.user._id,read:false},{$set:{read:true}});
 res.render('account/notifications.ejs',{items});
};
module.exports.wishlist=async(req,res)=>{
 const user=await User.findById(req.user._id).populate('wishlist');
 res.render('account/wishlist.ejs',{listings:user.wishlist||[]});
};
module.exports.toggleWishlist=async(req,res)=>{
 const id=req.params.id;const has=(req.user.wishlist||[]).some(x=>String(x)===id);
 await User.findByIdAndUpdate(req.user._id,has?{$pull:{wishlist:id}}:{$addToSet:{wishlist:id}});
 req.flash('success',has?'Removed from wishlist.':'Saved to wishlist.');
 res.redirect(req.get('referer')||'/listings');
};

module.exports.adminCoupon=async(req,res)=>{
 const b=req.body;
 if(b.action==='delete'){await Coupon.findByIdAndDelete(req.params.id)}
 else if(b.action==='toggle'){const c=await Coupon.findById(req.params.id);if(c){c.active=!c.active;await c.save()}}
 else{await Coupon.create({code:String(b.code||'').trim().toUpperCase(),type:b.type==='flat'?'flat':'percent',
  value:Number(b.value),maxDiscount:Number(b.maxDiscount||0),minSubtotal:Number(b.minSubtotal||0),
  usageLimit:Number(b.usageLimit||0),expiresAt:b.expiresAt?new Date(b.expiresAt):undefined,createdBy:req.user._id})}
 req.flash('success','Coupon updated.');res.redirect('/admin');};
module.exports.adminReview=async(req,res)=>{
 const status=['published','flagged','removed'].includes(req.body.status)?req.body.status:'published';
 await Review.findByIdAndUpdate(req.params.id,{status});
 req.flash('success','Review moderation saved.');res.redirect('/admin');};
module.exports.hostCalendar=async(req,res)=>{
 const listing=await Listing.findOne({_id:req.params.listingId,owner:req.user._id});
 if(!listing){req.flash('error','Listing not found.');return res.redirect('/host')}
 const bookings=await Booking.find({listing:listing._id,status:{$in:['confirmed','pending']},checkOut:{$gte:new Date()}})
  .populate('guest').sort({checkIn:1});
 res.render('host/calendar.ejs',{listing,bookings});};
module.exports.hostCalendarUpdate=async(req,res)=>{
 const listing=await Listing.findOne({_id:req.params.listingId,owner:req.user._id});
 if(!listing){req.flash('error','Listing not found.');return res.redirect('/host')}
 const b=req.body;
 if(b.action==='block'){const start=parseDate(b.start),end=parseDate(b.end);
  if(start&&end&&end>start){listing.blockedDates.push({start,end,reason:b.reason||'Blocked by host'})}
  else req.flash('error','Choose a valid blocked range.');}
 else if(b.action==='unblock'){listing.blockedDates=(listing.blockedDates||[]).filter(x=>String(x._id)!==b.blockId)}
 else if(b.action==='pricing'){listing.pricing={
  weekendMultiplier:Number(b.weekendMultiplier)||1,weeklyDiscountPct:Number(b.weeklyDiscountPct)||0,
  monthlyDiscountPct:Number(b.monthlyDiscountPct)||0,minNights:Number(b.minNights)||1,
  maxNights:Number(b.maxNights)||365,advanceNoticeDays:Number(b.advanceNoticeDays)||0};}
 await listing.save();req.flash('success','Calendar updated.');
 res.redirect(`/host/calendar/${listing._id}`);};
module.exports.wishlistCollections=async(req,res)=>{
 const user=await User.findById(req.user._id).populate('wishlistCollections.listings').populate('wishlist');
 res.render('account/wishlist.ejs',{listings:user.wishlist||[],collections:user.wishlistCollections||[]});};
module.exports.createCollection=async(req,res)=>{
 const name=String(req.body.name||'').trim().slice(0,60);
 if(name){req.user.wishlistCollections.push({name,listings:[]});await req.user.save()}
 req.flash('success','Collection created.');res.redirect('/wishlist');};
module.exports.addToCollection=async(req,res)=>{
 const col=(req.user.wishlistCollections||[]).id(req.body.collectionId);
 if(col&&!col.listings.some(x=>String(x)===req.params.id)){col.listings.push(req.params.id);await req.user.save()}
 req.flash('success','Saved to collection.');res.redirect(req.get('referer')||'/wishlist');};
module.exports.profile=(req,res)=>res.render('account/profile.ejs');
module.exports.updateProfile=async(req,res)=>{
 req.user.phone=req.body.phone||'';req.user.bio=String(req.body.bio||'').slice(0,500);
 req.user.languages=String(req.body.languages||'').slice(0,120);
 req.user.payout={upiId:String(req.body.upiId||'').trim(),accountName:String(req.body.accountName||'').trim()};
 await req.user.save();req.flash('success','Profile updated.');res.redirect('/profile')};
