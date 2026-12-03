-- AlterTable: datos de checkout online (todas nullable, no rompe filas existentes)
ALTER TABLE `Sales`
    ADD COLUMN `TrackingCode` VARCHAR(30) NULL,
    ADD COLUMN `PaymentIntentId` VARCHAR(100) NULL,
    ADD COLUMN `CustomerEmail` VARCHAR(100) NULL,
    ADD COLUMN `Subtotal` DECIMAL(18, 2) NULL,
    ADD COLUMN `Tax` DECIMAL(18, 2) NULL,
    ADD COLUMN `Shipping` DECIMAL(18, 2) NULL;

CREATE UNIQUE INDEX `Sales_TrackingCode_key` ON `Sales`(`TrackingCode`);
CREATE UNIQUE INDEX `Sales_PaymentIntentId_key` ON `Sales`(`PaymentIntentId`);
