import { PrismaClient } from '@prisma/client';
import { SUPPLIERS } from './catalog.seed';

interface SeedProduct {
    code: string; name: string; description: string; sub: string; presentation: string;
    supplier: number; cost: number; price: number; stock: number;
}

/** price = SalePrice sin IVA (el checkout suma IVA aparte). cost < price en todos los casos. */
const PRODUCTS: SeedProduct[] = [
    { code: 'ELE-001', name: 'Smartphone Galaxy A15 128GB', description: 'Pantalla 6.5", 128 GB, cámara de 50 MP', sub: 'Celulares', presentation: 'Unidad', supplier: 0, cost: 180000, price: 245000, stock: 25 },
    { code: 'ELE-002', name: 'Auriculares Bluetooth Pro', description: 'Cancelación de ruido, 30 h de batería', sub: 'Computadoras y accesorios', presentation: 'Unidad', supplier: 0, cost: 22000, price: 34900, stock: 40 },
    { code: 'ELE-003', name: 'Mouse inalámbrico ergonómico', description: 'Sensor óptico 1600 DPI, receptor USB', sub: 'Computadoras y accesorios', presentation: 'Unidad', supplier: 0, cost: 8000, price: 13500, stock: 60 },
    { code: 'ELE-004', name: 'Teclado mecánico retroiluminado', description: 'Switches rojos, layout español', sub: 'Computadoras y accesorios', presentation: 'Unidad', supplier: 0, cost: 28000, price: 46000, stock: 18 },
    { code: 'FER-001', name: 'Llave francesa ajustable 12"', description: 'Acero cromo-vanadio, apertura 35 mm', sub: 'Herramientas manuales', presentation: 'Unidad', supplier: 1, cost: 6500, price: 10900, stock: 35 },
    { code: 'FER-002', name: 'Juego de destornilladores x6', description: 'Puntas Phillips y planas, mango antideslizante', sub: 'Herramientas manuales', presentation: 'Set', supplier: 1, cost: 7000, price: 12500, stock: 30 },
    { code: 'ROP-001', name: 'Remera algodón básica', description: '100% algodón peinado, varios talles', sub: 'Camisetas', presentation: 'Unidad', supplier: 2, cost: 5500, price: 11900, stock: 80 },
    { code: 'ROP-002', name: 'Zapatillas urbanas', description: 'Suela de goma, capellada sintética', sub: 'Zapatos', presentation: 'Par', supplier: 2, cost: 38000, price: 64900, stock: 22 },
    { code: 'HOG-001', name: 'Set de ollas antiadherentes', description: '5 piezas con tapas de vidrio templado', sub: 'Utensilios de cocina', presentation: 'Set', supplier: 3, cost: 42000, price: 72000, stock: 12 },
    { code: 'HOG-002', name: 'Cuchillo de chef 20 cm', description: 'Acero inoxidable, mango ergonómico', sub: 'Utensilios de cocina', presentation: 'Unidad', supplier: 3, cost: 9000, price: 16500, stock: 28 },
    { code: 'DEP-001', name: 'Mancuernas hexagonales 5 kg', description: 'Recubiertas en goma, se venden por par', sub: 'Fitness', presentation: 'Par', supplier: 3, cost: 15000, price: 26000, stock: 20 },
    { code: 'DEP-002', name: 'Casco de ciclismo ajustable', description: 'Ventilado, regulación trasera, homologado', sub: 'Ciclismo', presentation: 'Unidad', supplier: 3, cost: 12000, price: 21500, stock: 25 },
    { code: 'JUG-001', name: 'Rompecabezas 1000 piezas', description: 'Paisaje de montaña, cartón reforzado', sub: 'Juegos de mesa', presentation: 'Caja', supplier: 3, cost: 4500, price: 8900, stock: 50 },
    { code: 'JUG-002', name: 'Bloques de construcción 500 pzs', description: 'Compatibles entre sí, +6 años', sub: 'Construcción', presentation: 'Caja', supplier: 3, cost: 14000, price: 24900, stock: 33 },
    { code: 'LIB-001', name: 'Cien años de soledad', description: 'Novela de Gabriel García Márquez, edición de bolsillo', sub: 'Novelas', presentation: 'Unidad', supplier: 3, cost: 8000, price: 14500, stock: 45 },
    { code: 'BEL-001', name: 'Crema hidratante facial 250 g', description: 'Con ácido hialurónico, piel normal a seca', sub: 'Cuidado de la piel', presentation: 'Frasco 250 g', supplier: 3, cost: 6000, price: 11500, stock: 70 },
    { code: 'MAS-001', name: 'Alimento balanceado perro adulto 5 kg', description: 'Sabor carne y cereales, razas medianas', sub: 'Alimento para perros', presentation: 'Bolsa 5 kg', supplier: 4, cost: 22000, price: 36900, stock: 40 },
    { code: 'ALI-001', name: 'Café molido premium 1 kg', description: 'Tostado medio, 100% arábica', sub: 'Café y té', presentation: 'Bolsa 1 kg', supplier: 4, cost: 9500, price: 16900, stock: 55 },
];

const imageFor = (code: string) => `https://picsum.photos/seed/panda-${code.toLowerCase()}/600/400`;

/** Products → Lots. Producto por Name único; lote por ProductCode único. */
export async function seedProducts(prisma: PrismaClient) {
    for (const p of PRODUCTS) {
        const sub = await prisma.subCategories.findFirstOrThrow({ where: { Name: p.sub } });
        const presentation = await prisma.presentations.findUniqueOrThrow({ where: { Name: p.presentation } });
        const supplier = await prisma.suppliers.findUniqueOrThrow({ where: { Email: SUPPLIERS[p.supplier].email } });

        const product = await prisma.products.upsert({
            where: { Name: p.name },
            update: { Description: p.description, SubCategoryId: sub.Id, PresentationId: presentation.Id, SupplierId: supplier.Id, State: 1 },
            create: {
                Name: p.name, Description: p.description, ImageUrl: imageFor(p.code),
                SubCategoryId: sub.Id, PresentationId: presentation.Id, SupplierId: supplier.Id,
                IsOwn: false, CreatedDate: new Date(),
            },
        });

        // Un lote por producto. En re-ejecuciones NO se pisa el stock (podría haber ventas): solo se crea si falta.
        await prisma.lots.upsert({
            where: { ProductCode: p.code },
            update: {},
            create: {
                ProductId: product.Id, LotCode: `LOT-${p.code}-001`, ProductCode: p.code,
                HasExpiredDate: false, stock: BigInt(p.stock),
                PurchasePrice: p.cost, SalePrice: p.price, CreatedDate: new Date(),
            },
        });
    }
    console.log(`  ✓ productos: ${PRODUCTS.length} (cada uno con su lote)`);
}
