import { Router } from "express";
import { MenuController } from "./menuController";
import { AuthToken } from "../../Middlewares/authtoken";
import { getMyMenus } from "../menu-access/handlers";
import { MenuDataSourceInfra } from "../../infractructure/datasource/menu.datasource.infra";
import { MenuRepositoryInfra } from "../../infractructure/repositories/menu.repository.infra";

export class MenuRoutes{

    static get route(): Router{
        const router = Router();

        const datasource = new MenuDataSourceInfra();
        const todoRepository = new MenuRepositoryInfra(datasource);        
        const ctrl = new MenuController( todoRepository );    
              
        router.use(AuthToken);
        // Menú del usuario logueado (antes de '/:id' para que no se interprete como id).
        router.get('/me', getMyMenus);
        router.post('/',ctrl.post);  
        router.get('/',ctrl.getMenus);
        router.get('/:id',ctrl.get);
        router.put('/:id',ctrl.put);
        router.delete('/:id',ctrl.delete);

        return router;
    }
}