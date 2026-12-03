import { Router } from "express";
import { AuthToken } from "../../../Middlewares/authtoken";
import { requireRole } from "../../../Middlewares/require-role";
import { STAFF_ROLES } from "../../../config/roles";
import { SaleController } from "./salecontroller";
import { SaleDataSourceInfra } from "../../../infractructure/datasource/sale/sale.datasource.infra";
import { SaleRepositoryInfra } from "../../../infractructure/repositories/sales/sale.repository.infra";

export class SaleRoutes{

    static get route(): Router{
        const router = Router();

        const datasource = new SaleDataSourceInfra();
        const todoRepository = new SaleRepositoryInfra(datasource);        
        const ctrl = new SaleController( todoRepository ); 

        // CRUD heredado de ventas: solo mostrador/administración. Online = /checkout, POS = /pos.
        router.use(AuthToken, requireRole(...STAFF_ROLES));
        router.get('/',ctrl.getAll);
        router.get('/:id',ctrl.get); 
        router.post('/',ctrl.post); 
        router.put('/:id',ctrl.put);
        router.delete('/:id',ctrl.delete);

        return router;
    }
}