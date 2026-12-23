const express=require('express');const router=express.Router();
const wrapAsync=require('../utils/wrapAsync');const {isLoggedIn,notSuspended}=require('../middlewares');
const c=require('../controllers/messages');
router.use(isLoggedIn,notSuspended);
router.get('/',wrapAsync(c.inbox));
router.post('/start/:listingId',wrapAsync(c.start));
router.get('/:id',wrapAsync(c.show));
router.post('/:id',wrapAsync(c.send));
module.exports=router;
