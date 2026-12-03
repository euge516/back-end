import { Router } from "express";
import { CategoryController } from "./categoryController";
import { AuthToken } from "../../Middlewares/authtoken";
import { requireRole } from "../../Middlewares/require-role";
import { ADMIN_ROLES } from "../../config/roles";
import { CategoryDataSourceInfra } from "../../infractructure/datasource/category.datasource.infra";
import { CategoryRepositoryInfra } from "../../infractructure/repositories/category.repository.infra";

export class CategoryRoutes{

    static get route(): Router{
        const router = Router();

        const datasource = new CategoryDataSourceInfra();
        const todoRepository = new CategoryRepositoryInfra(datasource);        
        const ctrl = new CategoryController( todoRepository );      
             
        // Lectura pública (el menú de categorías de la tienda); escritura solo para administradores.
        router.get('/',ctrl.getCategories);
        router.get('/:id',ctrl.get);

        router.use(AuthToken, requireRole(...ADMIN_ROLES));
        router.post('/',ctrl.post);
        router.put('/:id',ctrl.put);
        router.delete('/:id',ctrl.delete);

        return router;
    }
}