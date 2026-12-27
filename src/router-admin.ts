import express from 'express';
const routerAdmin = express.Router();
import sellerController from './controller/seller.controller';
import productController from './controller/product.controller';
import eventController from './controller/event.controller';
import orderController from './controller/order.controller';
import  makeUploader from './libs/utils/uploader';
// import {memberController} from './controller/member.controller'; then we import with {}. If you export wihout default you wont use {}

/* Seller (admin) */
routerAdmin.get("/", sellerController.goHome);
routerAdmin
.get("/login", sellerController.getLogin)
.post("/login", sellerController.processLogin)
routerAdmin
.get("/signup", sellerController.getSignup)
.post("/signup", 
  sellerController.allowFirstSellerOnly, // before the upload
  makeUploader("members").single("memberImage"), //middleware
  sellerController.processSignup) 

routerAdmin.get("/logout", sellerController.logout)
routerAdmin.get("/check-me", sellerController.checkAuthSession)

/* Product */
routerAdmin.get("/product/all", 
    sellerController.verifySeller, 
    productController.getAllProducts
);
routerAdmin.post("/product/create",
    sellerController.verifySeller, 
    // uploadProductImage.single('productImage'),
    makeUploader("products").array("productImages", 5), // for form data receiving
    productController.createNewProduct
);
routerAdmin.post("/product/:id",
    sellerController.verifySeller,
    productController.updateChosenProduct
); // id - Url variable

/* Users */
routerAdmin.get("/user/all", sellerController.verifySeller, sellerController.getUsers);
routerAdmin.post("/user/edit", sellerController.verifySeller, sellerController.updateChosenUser);

/* Events */
routerAdmin.get("/event/all", 
    sellerController.verifySeller, 
    eventController.getAllEventsAdmin
);
routerAdmin.post("/event/create",
    sellerController.verifySeller, 
    makeUploader("events").single("img"),
    eventController.createNewEvent
);
routerAdmin.post("/event/:id", 
    sellerController.verifySeller,
    makeUploader("events").single("img"),
    eventController.updateChosenEvent
);
routerAdmin.delete("/event/:id", 
    sellerController.verifySeller,
    eventController.deleteChosenEvent
);

/* Orders */
routerAdmin.get("/order/all", 
    sellerController.verifySeller, 
    orderController.getAllOrdersAdmin
);
routerAdmin.post("/order/approve",
    sellerController.verifySeller,
    orderController.approveOrder
);
routerAdmin.post("/order/reject",
    sellerController.verifySeller,
    orderController.rejectOrder
);

export default routerAdmin;