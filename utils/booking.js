const DAY=86400000;
function parseDate(v){const d=new Date(v);if(isNaN(d))return null;d.setUTCHours(0,0,0,0);return d}
function nightsBetween(a,b){return Math.round((b-a)/DAY)}
function overlaps(aStart,aEnd,bStart,bEnd){return aStart<bEnd && bStart<aEnd}
function pricingOf(listing){const p=(listing&&listing.pricing)||{};return{
 weekendMultiplier:Number(p.weekendMultiplier)||1,
 weeklyDiscountPct:Number(p.weeklyDiscountPct)||0,
 monthlyDiscountPct:Number(p.monthlyDiscountPct)||0,
 minNights:Number(p.minNights)||1,
 maxNights:Number(p.maxNights)||365,
 advanceNoticeDays:Number(p.advanceNoticeDays)||0};}
function couponDiscount(coupon,subtotal){
 if(!coupon)return 0;
 let d=coupon.type==='flat'?Number(coupon.value)||0:Math.round(subtotal*(Number(coupon.value)||0)/100);
 if(coupon.maxDiscount)d=Math.min(d,Number(coupon.maxDiscount));
 return Math.max(0,Math.min(d,subtotal));
}
function quote(listing,checkIn,checkOut,guests=1,coupon=null){
 const nights=nightsBetween(checkIn,checkOut);
 if(nights<1)throw new Error('Check-out must be after check-in');
 const rules=pricingOf(listing);
 if(nights<rules.minNights)throw new Error(`Minimum stay is ${rules.minNights} night(s).`);
 if(nights>rules.maxNights)throw new Error(`Maximum stay is ${rules.maxNights} night(s).`);
 const pricePerNight=Number(listing.price)||0;
 let nightlyTotal=0;const nightly=[];
 for(let i=0;i<nights;i++){const d=new Date(checkIn.getTime()+i*DAY);const dow=d.getUTCDay();
  const rate=Math.round(pricePerNight*((dow===0||dow===6)?rules.weekendMultiplier:1));
  nightly.push({date:d.toISOString().slice(0,10),rate});nightlyTotal+=rate;}
 let lengthDiscount=0;
 if(nights>=28&&rules.monthlyDiscountPct)lengthDiscount=Math.round(nightlyTotal*rules.monthlyDiscountPct/100);
 else if(nights>=7&&rules.weeklyDiscountPct)lengthDiscount=Math.round(nightlyTotal*rules.weeklyDiscountPct/100);
 const subtotal=nightlyTotal-lengthDiscount;
 const discount=couponDiscount(coupon,subtotal);
 const cleaningFee=Number(listing.cleaningFee||0);
 const serviceFee=Math.round((subtotal-discount+cleaningFee)*0.10);
 const taxable=subtotal-discount+cleaningFee+serviceFee;
 const taxes=Math.round(taxable*0.18);
 const total=taxable+taxes;
 const hostFee=Math.round((subtotal+cleaningFee)*0.03);
 const hostPayout=subtotal+cleaningFee-hostFee;
 return {nights,guests:Number(guests),pricePerNight,avgNightly:Math.round(nightlyTotal/nights),
  nightly,subtotal,lengthDiscount,discount,couponCode:coupon?coupon.code:undefined,
  cleaningFee,serviceFee,taxes,total,hostFee,hostPayout,currency:'INR'};
}
function blockedConflict(listing,checkIn,checkOut){
 return (listing.blockedDates||[]).find(b=>overlaps(checkIn,checkOut,new Date(b.start),new Date(b.end)))||null;
}
function stayRuleError(listing,checkIn,checkOut,now=new Date()){
 const rules=pricingOf(listing);const nights=nightsBetween(checkIn,checkOut);
 if(nights<rules.minNights)return `Minimum stay is ${rules.minNights} night(s).`;
 if(nights>rules.maxNights)return `Maximum stay is ${rules.maxNights} night(s).`;
 const earliest=parseDate(now);earliest.setUTCDate(earliest.getUTCDate()+rules.advanceNoticeDays);
 if(checkIn<earliest)return rules.advanceNoticeDays?`Host needs ${rules.advanceNoticeDays} day(s) advance notice.`:'Choose valid future dates.';
 if(blockedConflict(listing,checkIn,checkOut))return 'Those dates are blocked by the host. Pick different dates.';
 return null;
}
function refundFor(booking,now=new Date()){
 if(booking.paymentStatus!=='paid')return 0;
 const days=(new Date(booking.checkIn)-now)/DAY;
 const policy=booking.cancellationPolicy||'moderate';
 let pct=0;
 if(policy==='flexible')pct=days>=1?100:0;
 else if(policy==='strict')pct=days>=7?50:0;
 else pct=days>=5?100:days>=1?50:0;
 return Math.round(booking.total*pct/100);
}
function code(prefix){return prefix+'-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,7).toUpperCase()}
module.exports={parseDate,nightsBetween,overlaps,quote,refundFor,code,pricingOf,couponDiscount,blockedConflict,stayRuleError};
