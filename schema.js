const joi = require('joi');
const categories=["Trending","Rooms","Iconic Cities","Mountains","Castles","Amazing Pools","Camping","Farms","Arctic","Domes","Boats"];
module.exports.listingSchema = joi.object({
    listx:joi.object({
        title: joi.string().required(), desc: joi.string().required(),
        location: joi.string().required(), country: joi.string().allow("",null),
        price: joi.number().required().min(0), category: joi.string().valid(...categories).required(),
        img: joi.string().allow("",null),
        maxGuests: joi.number().min(1).max(50), bedrooms: joi.number().min(0).max(50),
        bathrooms: joi.number().min(0).max(50), cleaningFee: joi.number().min(0),
        amenities: joi.alternatives().try(joi.string().allow(""), joi.array().items(joi.string())),
        cancellationPolicy: joi.string().valid("flexible","moderate","strict"),
        instantBook: joi.alternatives().try(joi.boolean(), joi.string().valid("true","false","on")),
        status: joi.string().valid("published","paused"),
    }).required()
});
module.exports.reviewSchema = joi.object({
    review:joi.object({ rating: joi.number().required().min(1).max(5), comment: joi.string().required() }).required()
});
module.exports.bookingSchema = joi.object({
  checkIn: joi.date().required(), checkOut: joi.date().greater(joi.ref('checkIn')).required(),
  guests: joi.number().integer().min(1).max(50).required(), specialRequests: joi.string().allow("",null).max(1000)
});
