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
const {MAX_ATTEMPTS,MAX_RESENDS_PER_HOUR,RESEND_COOLDOWN_MS}=require('../utils/otp');
test('otp limits: 10min ttl, 5 attempts, 60s cooldown, 5 resends/hour',()=>{
 assert.equal(OTP_TTL_MS,10*60*1000);
 assert.equal(MAX_ATTEMPTS,5);
 assert.equal(RESEND_COOLDOWN_MS,60*1000);
 assert.equal(MAX_RESENDS_PER_HOUR,5);
});
test('expiry/cooldown null-safe, hash is email-bound',()=>{
 assert.equal(isExpired(null),true);
 assert.equal(isExpired(undefined),true);
 assert.equal(cooldownLeftMs(null),0);
 assert.notEqual(hashOtp('123456','a@b.com'),hashOtp('123456','b@b.com'));
 assert.equal(verifyOtpHash('', 'a@b.com', hashOtp('123456','a@b.com')),false);
 assert.equal(verifyOtpHash('123456','a@b.com',null),false);
});
