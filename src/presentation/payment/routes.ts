import { Router } from "express";
import { PaymentController } from "./paymentController";
import { AuthToken } from "../../Middlewares/authtoken";
import { requireRole } from "../../Middlewares/require-role";
import { ADMIN_ROLES } from "../../config/roles";

export class PaymentRoutes{

    static get route(): Router{
        const router = Router();
      
        const ctrl = new PaymentController(); 
               
        // Endpoints heredados de Stripe (incluye reembolsos): solo administración.
        router.use(AuthToken, requireRole(...ADMIN_ROLES));
        router.post('/create-payment-intent',ctrl.createPaymentIntent); 
        router.post('/confirm-payment',ctrl.confirmPayment);
        router.post('/create-checkout-session',ctrl.createCheckoutSession);
        router.post('/create-product',ctrl.createProduct);
        router.post('/retrieve-payment-intent',ctrl.retrievePaymentIntent);
        router.post('/refund-payment',ctrl.refundPayment);
        router.post('/create-customer',ctrl.createCustomer);

        return router;
    }
}