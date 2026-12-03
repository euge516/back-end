import { z } from 'zod';

const text = (label: string, max: number) =>
    z.string({ required_error: `${label} es obligatorio` }).trim().min(1, `${label} es obligatorio`).max(max, `${label} es demasiado largo`);

/**
 * Registro público. IMPORTANTE: no existe campo de rol; cualquier `RoleId`/`Role` enviado se
 * descarta (z.object elimina claves desconocidas) y el backend asigna COMPRADOR.
 */
export const registerSchema = z.object({
    FirstName: text('El nombre', 100),
    LastName: text('El apellido', 100),
    Email: z.string({ required_error: 'El correo es obligatorio' }).trim().toLowerCase().email('El correo no es válido').max(50, 'El correo es demasiado largo'),
    Phone: z.string({ required_error: 'El teléfono es obligatorio' }).trim().regex(/^\+?\d{6,20}$/, 'El teléfono no es válido'),
    auth: z.object({
        UserName: text('El usuario', 100).regex(/^[A-Za-z0-9._-]{3,100}$/, 'El usuario solo admite letras, números, . _ - (mín. 3)'),
        UserPass: z.string({ required_error: 'La contraseña es obligatoria' }).min(8, 'La contraseña debe tener entre 8 y 20 caracteres').max(20, 'La contraseña debe tener entre 8 y 20 caracteres'),
    }),
    address: z.object({
        Country: text('El país', 150),
        Province: text('La provincia', 150),
        Location: text('La localidad', 150),
        Street: text('La calle', 100),
        StreetNumber: text('El número', 50),
        BetweenStreet: text('Entre calles', 100),
    }),
});

export type RegisterInput = z.infer<typeof registerSchema>;
