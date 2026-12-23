const Listing=require('../models/listing');const Booking=require('../models/booking');
const User=require('../models/user');const Notification=require('../models/notification');
const {notify}=require('../utils/notify');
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
 const [users,listings,bookings]=await Promise.all([
  User.find().sort({createdAt:-1}).limit(100),Listing.find().populate('owner').sort({createdAt:-1}).limit(100),
  Booking.find().populate('listing guest host').sort({createdAt:-1}).limit(100)]);
 const paid=bookings.filter(b=>b.paymentStatus==='paid');
 res.render('admin/dashboard.ejs',{users,listings,bookings,stats:{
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
 if(['published','paused'].includes(req.body.status))l.status=req.body.status;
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

module.exports.profile=(req,res)=>res.render('account/profile.ejs');
module.exports.updateProfile=async(req,res)=>{req.user.phone=req.body.phone||'';await req.user.save();req.flash('success','Profile updated.');res.redirect('/profile')};
