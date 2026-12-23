const test=require('node:test');const assert=require('node:assert');
const {generateOtp,hashOtp,verifyOtpHash,isExpired,cooldownLeftMs,OTP_TTL_MS}=require('../utils/otp');
test('otp is 6 digits',()=>{for(let i=0;i<50;i++)assert.match(generateOtp(),/^\d{6}$/);});
test('hash verify roundtrip, wrong code/email fails',()=>{
 const h=hashOtp('123456','a@b.com');
 assert.equal(verifyOtpHash('123456','a@b.com',h),true);
 assert.equal(verifyOtpHash('000000','a@b.com',h),false);
 assert.equal(verifyOtpHash('123456','x@b.com',h),false);
 assert.notEqual(h,'123456');
});
test('expiry and cooldown',()=>{
 assert.equal(isExpired(new Date(Date.now()-1000)),true);
 assert.equal(isExpired(new Date(Date.now()+OTP_TTL_MS)),false);
 assert.ok(cooldownLeftMs(new Date())>0);
 assert.equal(cooldownLeftMs(new Date(Date.now()-61000)),0);
});
