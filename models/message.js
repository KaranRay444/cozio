const mongoose=require('mongoose');const {Schema}=mongoose;
const conversationSchema=new Schema({
 listing:{type:Schema.Types.ObjectId,ref:'Listing',index:true},
 booking:{type:Schema.Types.ObjectId,ref:'Booking'},
 guest:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
 host:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
 lastMessageAt:{type:Date,default:Date.now},
 lastMessagePreview:String
},{timestamps:true});
conversationSchema.index({listing:1,guest:1,host:1},{unique:true,sparse:true});
const Conversation=mongoose.model('Conversation',conversationSchema);
const messageSchema=new Schema({
 conversation:{type:Schema.Types.ObjectId,ref:'Conversation',required:true,index:true},
 sender:{type:Schema.Types.ObjectId,ref:'User',required:true},
 body:{type:String,required:true,maxlength:2000,trim:true},
 readBy:[{type:Schema.Types.ObjectId,ref:'User'}]
},{timestamps:true});
const Message=mongoose.model('Message',messageSchema);
module.exports={Conversation,Message};
