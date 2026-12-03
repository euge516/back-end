import { Router } from "express";
import { UserController } from "./userController";
import { UserRepositoryInfra } from "../../infractructure/repositories/user.repository.infra";
import { UserDataSourceInfra } from "../../infractructure/datasource/user.datasource.infra";
import { EmailService } from "../../config/email.service";
import { envs } from "../../config/envs";
import { AuthToken } from "../../Middlewares/authtoken";
import { requireRole } from "../../Middlewares/require-role";
import { ADMIN_ROLES } from "../../config/roles";
import { getUserMenus, putUserMenus } from "../menu-access/handlers";

export class UserRoutes{

    static get route(): Router{
        const router = Router();

        const emailService = new EmailService(
            envs.MAILER_SERVICE,
            envs.MAILER_EMAIL,
            envs.MAILER_SECRET_KEY,
            envs.SEND_EMAIL,
          );
        const datasource = new UserDataSourceInfra(emailService);
        const todoRepository = new UserRepositoryInfra(datasource);        
        const Ctrl = new UserController( todoRepository );  

        router.post('/',Ctrl.post);       
        router.use(AuthToken);
        // Asignación de menús: solo ADMIN / SUPER_ADMIN.
        router.get('/:id/menus', requireRole(...ADMIN_ROLES), getUserMenus);
        router.put('/:id/menus', requireRole(...ADMIN_ROLES), putUserMenus);
        // Gestión de usuarios (incluye datos de cuentas): solo administración.
        router.get('/',requireRole(...ADMIN_ROLES),Ctrl.getUsers);     
        router.get('/:id',requireRole(...ADMIN_ROLES),Ctrl.get);
        router.put('/:id',requireRole(...ADMIN_ROLES),Ctrl.put);
        router.delete('/:id',requireRole(...ADMIN_ROLES),Ctrl.delete);

        return router;
    }
}