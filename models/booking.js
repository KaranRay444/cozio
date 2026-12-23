const mongoose=require('mongoose');const {Schema}=mongoose;
const s=new Schema({
 listing:{type:Schema.Types.ObjectId,ref:'Listing',required:true,index:true},
 guest:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
 host:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
 checkIn:{type:Date,required:true},checkOut:{type:Date,required:true},
 guests:{type:Number,default:1,min:1},nights:Number,pricePerNight:Number,subtotal:Number,
 cleaningFee:{type:Number,default:0},serviceFee:Number,taxes:Number,total:Number,
 hostFee:Number,hostPayout:Number,currency:{type:String,default:'INR'},
 status:{type:String,enum:['pending','confirmed','rejected','cancelled','completed'],default:'pending',index:true},
 paymentStatus:{type:String,enum:['unpaid','paid','failed','refunded','partially_refunded'],default:'unpaid'},
 paymentProvider:String,paymentId:String,paymentOrderId:String,paidAt:Date,
 confirmationCode:{type:String,unique:true,sparse:true},invoiceNumber:{type:String,unique:true,sparse:true},
 cancellationPolicy:{type:String,enum:['flexible','moderate','strict'],default:'moderate'},
 cancelledAt:Date,cancelledBy:{type:Schema.Types.ObjectId,ref:'User'},refundAmount:{type:Number,default:0},
 payoutStatus:{type:String,enum:['pending','paid','not_applicable'],default:'pending'},
 specialRequests:String,holdExpiresAt:Date,couponCode:String,discount:{type:Number,default:0},lengthDiscount:{type:Number,default:0},couponCounted:{type:Boolean,default:false}
},{timestamps:true});
s.index({listing:1,checkIn:1,checkOut:1,status:1});
module.exports=mongoose.model('Booking',s);
