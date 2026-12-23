const express=require('express');const router=express.Router();
const Listing=require('../models/listing');const Booking=require('../models/booking');
const {parseDate,quote}=require('../utils/booking');const wrapAsync=require('../utils/wrapAsync');
router.get('/listings',wrapAsync(async(req,res)=>{
 const q={status:{$ne:'paused'}};
 if(req.query.search)q.$or=[{title:new RegExp(req.query.search,'i')},{location:new RegExp(req.query.search,'i')}];
 if(req.query.category)q.category=req.query.category;
 if(req.query.maxPrice)q.price={$lte:Number(req.query.maxPrice)};
 res.json({data:await Listing.find(q).limit(50).lean()});
}));
router.get('/listings/:id/availability',wrapAsync(async(req,res)=>{
 const bookings=await Booking.find({listing:req.params.id,status:{$in:['confirmed','pending']},checkOut:{$gte:new Date()}})
  .select('checkIn checkOut status').lean();
 res.json({data:bookings});
}));
router.get('/listings/:id/quote',wrapAsync(async(req,res)=>{
 const listing=await Listing.findById(req.params.id);if(!listing)return res.status(404).json({error:'Not found'});
 try{res.json({data:quote(listing,parseDate(req.query.checkIn),parseDate(req.query.checkOut),req.query.guests||1)})}
 catch(e){res.status(400).json({error:e.message})}
}));
module.exports=router;
