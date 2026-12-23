const DAY=86400000;
function parseDate(v){const d=new Date(v);if(isNaN(d))return null;d.setUTCHours(0,0,0,0);return d}
function nightsBetween(a,b){return Math.round((b-a)/DAY)}
function overlaps(aStart,aEnd,bStart,bEnd){return aStart<bEnd && bStart<aEnd}
function quote(listing,checkIn,checkOut,guests=1){
 const nights=nightsBetween(checkIn,checkOut);
 if(nights<1)throw new Error('Check-out must be after check-in');
 const pricePerNight=Number(listing.price)||0;
 const subtotal=pricePerNight*nights;
 const cleaningFee=Number(listing.cleaningFee||0);
 const serviceFee=Math.round((subtotal+cleaningFee)*0.10);
 const taxable=subtotal+cleaningFee+serviceFee;
 const taxes=Math.round(taxable*0.18);
 const total=taxable+taxes;
 const hostFee=Math.round((subtotal+cleaningFee)*0.03);
 const hostPayout=subtotal+cleaningFee-hostFee;
 return {nights,guests:Number(guests),pricePerNight,subtotal,cleaningFee,serviceFee,taxes,total,hostFee,hostPayout,currency:'INR'};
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
module.exports={parseDate,nightsBetween,overlaps,quote,refundFor,code};
