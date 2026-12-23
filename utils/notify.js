const Notification=require('../models/notification');
const {sendMail}=require('./mail');
async function notify(user,title,message,link){
 if(!user)return;
 try{await Notification.create({user:user._id||user,title,message,link})}catch(e){console.error('notify',e.message)}
 try{ if(user.email) await sendMail({to:user.email,subject:title,text:message}); }catch(e){console.error('mail',e.message)}
}
module.exports={notify};
