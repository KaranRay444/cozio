const test=require('node:test');const assert=require('node:assert');
const {quote,overlaps,refundFor,parseDate,couponDiscount,blockedConflict,stayRuleError}=require('../utils/booking');
test('quote calculates nights, fees, tax, payout',()=>{
 const q=quote({price:1000,cleaningFee:200},parseDate('2027-01-01'),parseDate('2027-01-04'),2);
 assert.equal(q.nights,3);assert.equal(q.subtotal,3000);assert.equal(q.serviceFee,320);
 assert.equal(q.taxes,634);assert.equal(q.total,4154);assert.equal(q.hostPayout,3104);
});
test('overlap uses checkout-exclusive dates',()=>{
 assert.equal(overlaps(parseDate('2027-01-01'),parseDate('2027-01-03'),parseDate('2027-01-03'),parseDate('2027-01-05')),false);
 assert.equal(overlaps(parseDate('2027-01-01'),parseDate('2027-01-04'),parseDate('2027-01-03'),parseDate('2027-01-05')),true);
});
test('moderate refund tiers',()=>{
 const b={paymentStatus:'paid',total:1000,checkIn:parseDate('2027-01-10'),cancellationPolicy:'moderate'};
 assert.equal(refundFor(b,parseDate('2027-01-01')),1000);
 assert.equal(refundFor(b,parseDate('2027-01-08')),500);
 assert.equal(refundFor(b,parseDate('2027-01-10')),0);
});

test('weekend multiplier and weekly discount',()=>{
 const listing={price:1000,cleaningFee:0,pricing:{weekendMultiplier:1.5,weeklyDiscountPct:10}};
 const q=quote(listing,parseDate('2027-01-01'),parseDate('2027-01-08'),2); // Fri->Fri, 7 nights, Sat+Sun at 1500
 assert.equal(q.nights,7);assert.equal(q.lengthDiscount,800);assert.equal(q.subtotal,7200);
});
test('coupon percent with cap and flat',()=>{
 assert.equal(couponDiscount({type:'percent',value:10,maxDiscount:500},10000),500);
 assert.equal(couponDiscount({type:'flat',value:300},10000),300);
 const q=quote({price:1000,cleaningFee:0},parseDate('2027-02-01'),parseDate('2027-02-03'),1,{code:'X',type:'percent',value:10});
 assert.equal(q.discount,200);assert.equal(q.couponCode,'X');
});
test('blocked dates and stay rules',()=>{
 const listing={price:1000,blockedDates:[{start:parseDate('2027-03-05'),end:parseDate('2027-03-07')}],
  pricing:{minNights:2,advanceNoticeDays:1}};
 assert.ok(blockedConflict(listing,parseDate('2027-03-06'),parseDate('2027-03-08')));
 assert.equal(blockedConflict(listing,parseDate('2027-03-07'),parseDate('2027-03-09')),null);
 assert.match(stayRuleError(listing,parseDate('2027-03-10'),parseDate('2027-03-11'),parseDate('2027-03-01')),/Minimum stay/);
 assert.match(stayRuleError(listing,parseDate('2027-03-05'),parseDate('2027-03-08'),parseDate('2027-03-01')),/blocked/);
});
