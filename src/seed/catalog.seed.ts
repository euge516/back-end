import { PrismaClient } from '@prisma/client';

export const CATALOG: { category: string; description: string; subs: string[] }[] = [
    { category: 'Electrónica', description: 'Celulares, computadoras y accesorios', subs: ['Celulares', 'Computadoras y accesorios'] },
    { category: 'Ferretería', description: 'Herramientas y artículos de obra', subs: ['Plomería', 'Herramientas manuales'] },
    { category: 'Ropa y Accesorios', description: 'Indumentaria y calzado', subs: ['Camisetas', 'Zapatos'] },
    { category: 'Hogar y cocina', description: 'Todo para el hogar', subs: ['Utensilios de cocina', 'Decoración'] },
    { category: 'Deportes', description: 'Fitness y deportes al aire libre', subs: ['Fitness', 'Ciclismo'] },
    { category: 'Juguetes', description: 'Juegos y entretenimiento', subs: ['Juegos de mesa', 'Construcción'] },
    { category: 'Libros', description: 'Lectura y formación', subs: ['Novelas', 'Técnicos'] },
    { category: 'Belleza', description: 'Cuidado personal', subs: ['Cuidado de la piel', 'Perfumes'] },
    { category: 'Mascotas', description: 'Todo para tu mascota', subs: ['Alimento para perros', 'Accesorios para gatos'] },
    { category: 'Alimentos y bebidas', description: 'Almacén y bebidas', subs: ['Café y té', 'Snacks'] },
];

export const PRESENTATIONS = [
    'Unidad', 'Par', 'Set', 'Caja', 'Pack x3', 'Botella 500 ml', 'Botella 1 L', 'Bolsa 1 kg', 'Bolsa 5 kg', 'Frasco 250 g',
];

export const SUPPLIERS = [
    { company: 'TecnoMayorista SA', address: 'Av. Corrientes 1500, CABA', email: 'ventas@tecnomayorista.test', phone: '+541140000001', web: 'https://tecnomayorista.test' },
    { company: 'Ferretera del Litoral', address: 'Bv. Oroño 800, Rosario', email: 'pedidos@ferreteralitoral.test', phone: '+543414000002', web: null },
    { company: 'Textil Andina', address: 'San Martín 450, Mendoza', email: 'comercial@textilandina.test', phone: '+542614000003', web: null },
    { company: 'Distribuidora Hogar Plus', address: 'Av. Colón 2100, Córdoba', email: 'info@hogarplus.test', phone: '+543514000004', web: 'https://hogarplus.test' },
    { company: 'Alimentos del Sur', address: 'Ruta 3 km 12, Bahía Blanca', email: 'ventas@alimentosdelsur.test', phone: '+542914000005', web: null },
];

/** Categories → SubCategories → Presentations → Suppliers. Idempotente (claves naturales). */
export async function seedCatalog(prisma: PrismaClient) {
    for (const c of CATALOG) {
        const category = await prisma.categories.upsert({
            where: { Name: c.category },
            update: { Description: c.description, State: 1 },
            create: { Name: c.category, Description: c.description, CreatedDate: new Date() },
        });
        // SubCategories no tiene nombre único: se busca por (categoría, nombre) para no duplicar.
        for (const name of c.subs) {
            const found = await prisma.subCategories.findFirst({ where: { CategoryId: category.Id, Name: name } });
            if (found) await prisma.subCategories.update({ where: { Id: found.Id }, data: { State: 1 } });
            else await prisma.subCategories.create({
                data: { CategoryId: category.Id, Name: name, Description: `${name} (${c.category})`, CreatedDate: new Date() },
            });
        }
    }
    console.log(`  ✓ categorías: ${CATALOG.length} · subcategorías: ${CATALOG.reduce((a, c) => a + c.subs.length, 0)}`);

    for (const name of PRESENTATIONS) {
        await prisma.presentations.upsert({
            where: { Name: name },
            update: { State: 1 },
            create: { Name: name, Description: `Presentación: ${name}`, CreatedDate: new Date() },
        });
    }
    console.log(`  ✓ presentaciones: ${PRESENTATIONS.length}`);

    for (const s of SUPPLIERS) {
        await prisma.suppliers.upsert({
            where: { Email: s.email },
            update: { CompanyName: s.company, Address: s.address, Phone: s.phone, Web: s.web, State: 1 },
            create: { CompanyName: s.company, Address: s.address, Email: s.email, Phone: s.phone, Web: s.web, CreatedDate: new Date() },
        });
    }
    console.log(`  ✓ proveedores: ${SUPPLIERS.length}`);
}
