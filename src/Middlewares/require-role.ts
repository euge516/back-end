import { NextFunction, Request, Response } from 'express';

/**
 * Autorización por rol. Debe ir DESPUÉS de AuthToken (que carga req.userlogin con su Role).
 * Ej.: router.post('/', requireRole(ROLES.EMPLEADO, ROLES.ADMIN), ctrl.post)
 */
export const requireRole = (...allowed: string[]) =>
    (req: Request, res: Response, next: NextFunction) => {
        const account = (req as any).userlogin;
        const role: string | undefined = account?.Role?.Name;

        if (!account) {
            return res.status(401).json({ message: 'No ha iniciado sesión' });
        }
        if (!role || !allowed.includes(role)) {
            return res.status(403).json({ message: 'No tiene permisos para realizar esta acción' });
        }
        next();
    };
