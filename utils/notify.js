const Notification=require('../models/notification');
async function notify(user,title,message,link){
 if(!user)return;
 try{await Notification.create({user:user._id||user,title,message,link})}catch(e){console.error('notify',e.message)}
 // Optional free email via Resend when configured.
 try{
  if(process.env.RESEND_API_KEY && user.email){
   await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json'},
   body:JSON.stringify({from:process.env.MAIL_FROM||'Cozio <onboarding@resend.dev>',to:[user.email],subject:title,text:message})});
  }
 }catch(e){console.error('mail',e.message)}
}
module.exports={notify};
