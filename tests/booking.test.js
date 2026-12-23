const test=require('node:test');const assert=require('node:assert');
const {quote,overlaps,refundFor,parseDate}=require('../utils/booking');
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
