-- Cierre de caja con conteo (monto final, esperado, diferencia, quién cierra y observación).
ALTER TABLE `CashSessions`
    ADD COLUMN `ClosingAmount` DECIMAL(18, 2) NULL,
    ADD COLUMN `ExpectedCash` DECIMAL(18, 2) NULL,
    ADD COLUMN `Difference` DECIMAL(18, 2) NULL,
    ADD COLUMN `ClosedByAccountId` VARCHAR(191) NULL,
    ADD COLUMN `CloseNote` VARCHAR(250) NULL;
CREATE INDEX `CashSessions_OpenedAt_idx` ON `CashSessions`(`OpenedAt`);

-- Dinero dejado para el próximo cajero.
CREATE TABLE `CashLeftovers` (
    `Id` VARCHAR(191) NOT NULL,
    `CashSessionId` VARCHAR(191) NOT NULL,
    `CreatedById` VARCHAR(191) NOT NULL,
    `Amount` DECIMAL(18, 2) NOT NULL,
    `Note` VARCHAR(250) NULL,
    `CreatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ConsumedBySessionId` VARCHAR(191) NULL,
    `ConsumedAt` DATETIME(3) NULL,
    INDEX `CashLeftovers_CashSessionId_idx`(`CashSessionId`),
    INDEX `CashLeftovers_ConsumedBySessionId_CreatedAt_idx`(`ConsumedBySessionId`, `CreatedAt`),
    PRIMARY KEY (`Id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `CashLeftovers` ADD CONSTRAINT `CashLeftovers_CashSessionId_fkey` FOREIGN KEY (`CashSessionId`) REFERENCES `CashSessions`(`Id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Auditoría.
CREATE TABLE `AuditLogs` (
    `Id` VARCHAR(191) NOT NULL,
    `Action` VARCHAR(40) NOT NULL,
    `EntityType` VARCHAR(40) NOT NULL,
    `EntityId` VARCHAR(100) NOT NULL,
    `ActorAccountId` VARCHAR(191) NOT NULL,
    `Payload` JSON NULL,
    `CreatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `AuditLogs_EntityType_EntityId_idx`(`EntityType`, `EntityId`),
    INDEX `AuditLogs_CreatedAt_idx`(`CreatedAt`),
    PRIMARY KEY (`Id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `Sales_SaleType_CreatedAt_idx` ON `Sales`(`SaleType`, `CreatedAt`);
