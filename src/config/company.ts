/** Datos de la empresa que se imprimen en el ticket. Configurables por entorno. */
export const company = {
    name: process.env.COMPANY_NAME ?? 'Panda',
    legalName: process.env.COMPANY_LEGAL_NAME ?? 'Panda S.A.',
    taxId: process.env.COMPANY_TAX_ID ?? 'CUIT 30-00000000-0',
    address: process.env.COMPANY_ADDRESS ?? 'Av. Siempreviva 742, Rosario, Santa Fe',
    phone: process.env.COMPANY_PHONE ?? '+54 341 000-0000',
};
