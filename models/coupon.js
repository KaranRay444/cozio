const mongoose=require('mongoose');const {Schema}=mongoose;
const s=new Schema({
 code:{type:String,required:true,unique:true,uppercase:true,trim:true,index:true},
 type:{type:String,enum:['percent','flat'],default:'percent'},
 value:{type:Number,required:true,min:1},
 maxDiscount:{type:Number,default:0,min:0},
 minSubtotal:{type:Number,default:0,min:0},
 active:{type:Boolean,default:true},
 expiresAt:Date,
 usageLimit:{type:Number,default:0,min:0},
 usedCount:{type:Number,default:0,min:0},
 createdBy:{type:Schema.Types.ObjectId,ref:'User'}
},{timestamps:true});
s.methods.isUsable=function(subtotal=0,now=new Date()){
 if(!this.active)return 'This coupon is not active.';
 if(this.expiresAt&&this.expiresAt<now)return 'This coupon has expired.';
 if(this.usageLimit&&this.usedCount>=this.usageLimit)return 'This coupon has reached its usage limit.';
 if(subtotal<this.minSubtotal)return `This coupon needs a subtotal of at least Rs ${this.minSubtotal}.`;
 return null;
};
module.exports=mongoose.model('Coupon',s);
