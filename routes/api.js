const express=require('express');const router=express.Router();
const Listing=require('../models/listing');const Booking=require('../models/booking');
const Coupon=require('../models/coupon');
const {parseDate,quote,overlaps}=require('../utils/booking');const wrapAsync=require('../utils/wrapAsync');
const esc=s=>String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

router.get('/listings',wrapAsync(async(req,res)=>{
 const q={status:{$nin:['paused','flagged']}};
 if(req.query.search){const rx=new RegExp(esc(req.query.search),'i');
  q.$or=[{title:rx},{location:rx},{country:rx},{category:rx}];}
 if(req.query.category)q.category=req.query.category;
 if(req.query.propertyType)q.propertyType=req.query.propertyType;
 if(req.query.minPrice||req.query.maxPrice){q.price={};
  if(req.query.minPrice)q.price.$gte=Number(req.query.minPrice);
  if(req.query.maxPrice)q.price.$lte=Number(req.query.maxPrice);}
 if(req.query.guests)q.maxGuests={$gte:Number(req.query.guests)};
 if(req.query.bedrooms)q.bedrooms={$gte:Number(req.query.bedrooms)};
 if(req.query.instantBook==='true')q.instantBook=true;
 if(req.query.amenities)q.amenities={$all:String(req.query.amenities).split(',').map(x=>x.trim()).filter(Boolean)
  .map(a=>new RegExp('^'+esc(a)+'$','i'))};
 const sortMap={priceAsc:{price:1},priceDesc:{price:-1},newest:{createdAt:-1},rating:{ratingAvg:-1}};
 let data=await Listing.find(q).sort(sortMap[req.query.sort]||{}).limit(50).lean();
 const ci=parseDate(req.query.checkIn),co=parseDate(req.query.checkOut);
 if(ci&&co&&co>ci){
  const booked=await Booking.find({status:'confirmed',checkIn:{$lt:co},checkOut:{$gt:ci}}).select('listing').lean();
  const taken=new Set(booked.map(b=>String(b.listing)));
  data=data.filter(l=>!taken.has(String(l._id))&&!(l.blockedDates||[]).some(b=>overlaps(ci,co,new Date(b.start),new Date(b.end))));
 }
 res.json({data});
}));
router.get('/listings/:id',wrapAsync(async(req,res)=>{
 const listing=await Listing.findById(req.params.id).populate('owner','username role').lean();
 if(!listing)return res.status(404).json({error:'Not found'});
 res.json({data:listing});
}));
router.get('/listings/:id/availability',wrapAsync(async(req,res)=>{
 const listing=await Listing.findById(req.params.id).select('blockedDates pricing').lean();
 if(!listing)return res.status(404).json({error:'Not found'});
 const bookings=await Booking.find({listing:req.params.id,status:{$in:['confirmed','pending']},checkOut:{$gte:new Date()}})
  .select('checkIn checkOut status').lean();
 res.json({data:{bookings,blockedDates:listing.blockedDates||[],pricing:listing.pricing||{}}});
}));
router.get('/listings/:id/quote',wrapAsync(async(req,res)=>{
 const listing=await Listing.findById(req.params.id);if(!listing)return res.status(404).json({error:'Not found'});
 try{
  const ci=parseDate(req.query.checkIn),co=parseDate(req.query.checkOut);
  let coupon=null;
  if(req.query.couponCode){
   coupon=await Coupon.findOne({code:String(req.query.couponCode).trim().toUpperCase()});
   const base=quote(listing,ci,co,req.query.guests||1);
   const err=!coupon?'Invalid coupon code.':coupon.isUsable(base.subtotal);
   if(err)return res.status(400).json({error:err});
  }
  res.json({data:quote(listing,ci,co,req.query.guests||1,coupon)});
 }catch(e){res.status(400).json({error:e.message})}
}));
router.post('/coupons/validate',wrapAsync(async(req,res)=>{
 const coupon=await Coupon.findOne({code:String(req.body.code||'').trim().toUpperCase()});
 if(!coupon)return res.status(404).json({error:'Invalid coupon code.'});
 const err=coupon.isUsable(Number(req.body.subtotal||0));
 if(err)return res.status(400).json({error:err});
 res.json({data:{code:coupon.code,type:coupon.type,value:coupon.value,maxDiscount:coupon.maxDiscount}});
}));
router.post('/cron/complete-stays',wrapAsync(async(req,res)=>{
 if(process.env.CRON_SECRET&&req.get('x-cron-secret')!==process.env.CRON_SECRET)
  return res.status(401).json({error:'Unauthorized'});
 const out=await Booking.updateMany({status:'confirmed',checkOut:{$lt:new Date()}},{$set:{status:'completed'}});
 res.json({data:{completed:out.modifiedCount||0}});
}));
module.exports=router;
