import { Router } from "express";
import { ContactRoutes } from "../contact/routes";
import { envs } from "../../config/envs";
import { UserRoutes } from "../user/routes.user";
import { AuthRoutes } from "../auth/routes.auth";
import { AddressRoutes } from "../address/routes";
import { CategoryRoutes } from "../category/routes";
import { LotRoutes } from "../lot/routes";
import { MenuRoutes } from "../menu/routes";
import { PresentationRoutes } from "../presentation/routes";
import { ProductRoutes } from "../product/routes";
import { RoleRoutes } from "../role/routes";
import { SubMenuRoutes } from "../submenu/routes";
import { SubCategoryRoutes } from '../subcategory/routes';

import { SupplierRoutes } from "../supplier/routes";  
//#region Documentation
    import './contactdoc';
    import './auth-doc';
    import './user-doc';
    import './lot-doc';
    import './category-doc';
    import './menu-doc';
    import './presentation-doc';
    import './product-doc';
    import './role-doc';
    import './submenu-doc';
import { ImagenRoutes } from "../imagen/routes";
import { AccountMenuItemRoutes } from "../accountMenuItem/routes";
import { PointRoutes } from "../sales/point/routes";
import { SaleDetailRoutes } from "../sales/saledetail/routes";
import { SaleRoutes } from "../sales/sale/routes";
import { PaymentRoutes } from "../payment/routes";
import { CheckoutRoutes } from "../checkout/routes";
import { PosRoutes } from "../pos/routes";
import { OrdersRoutes } from "../orders/routes";
import { PointsRoutes } from "../points/routes";
import { DashboardRoutes } from "../dashboard/routes";
//#endregion


export class AppRoutes{

    static get route(): Router{
        const router = Router();

        router.use(`/api/${ envs.APP_API_VERSION }/auth`,AuthRoutes.route,);    
        router.use(`/api/${ envs.APP_API_VERSION }/users`,UserRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/contacts`,ContactRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/users`,UserRoutes.route);        
        router.use(`/api/${ envs.APP_API_VERSION }/addresses`,AddressRoutes.route);      
        router.use(`/api/${ envs.APP_API_VERSION }/categories`,CategoryRoutes.route);  
        router.use(`/api/${ envs.APP_API_VERSION }/lots`,LotRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/menus`,MenuRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/presentations`,PresentationRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/products`,ProductRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/roles`,RoleRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/subcategories`,SubCategoryRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/submenus`,SubMenuRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/suppliers`, SupplierRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/imagenes`, ImagenRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/accountmenuitem`, AccountMenuItemRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/points`, PointRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/saledetails`, SaleDetailRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/sales`, SaleRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/payments`, PaymentRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/checkout`, CheckoutRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/pos`, PosRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/orders`, OrdersRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/loyalty`, PointsRoutes.route);
        router.use(`/api/${ envs.APP_API_VERSION }/dashboard`, DashboardRoutes.route);
        return router;
    }
}