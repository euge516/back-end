-- Points.SaleId pasa a opcional (los canjes no pertenecen a una venta) y se agrega Kind.
ALTER TABLE `Points` DROP FOREIGN KEY `Points_SaleId_fkey`;
DROP INDEX `Points_SaleId_fkey` ON `Points`;
ALTER TABLE `Points` ADD COLUMN `Kind` VARCHAR(10) NOT NULL DEFAULT 'EARN',
    MODIFY `SaleId` VARCHAR(191) NULL;

-- Estado de preparación del pedido online y descuento.
ALTER TABLE `Sales` ADD COLUMN `Discount` DECIMAL(18, 2) NULL,
    ADD COLUMN `FulfillmentStatus` VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    ADD COLUMN `StatusUpdatedAt` DATETIME(3) NULL;

-- Turnos de caja (reporte Z).
CREATE TABLE `CashSessions` (
    `Id` VARCHAR(191) NOT NULL,
    `AccountId` VARCHAR(191) NOT NULL,
    `OpenedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ClosedAt` DATETIME(3) NULL,
    `OpeningAmount` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `ZNumber` INTEGER NULL,
    `ZReport` JSON NULL,
    INDEX `CashSessions_AccountId_ClosedAt_idx`(`AccountId`, `ClosedAt`),
    PRIMARY KEY (`Id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `Sales_FulfillmentStatus_idx` ON `Sales`(`FulfillmentStatus`);
CREATE INDEX `Sales_OpenWorkTurnId_idx` ON `Sales`(`OpenWorkTurnId`);

ALTER TABLE `CashSessions` ADD CONSTRAINT `CashSessions_AccountId_fkey` FOREIGN KEY (`AccountId`) REFERENCES `Accounts`(`Id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Points` ADD CONSTRAINT `Points_SaleId_fkey` FOREIGN KEY (`SaleId`) REFERENCES `Sales`(`Id`) ON DELETE SET NULL ON UPDATE CASCADE;
