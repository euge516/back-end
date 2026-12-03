insert into menues(Id, Position, Name, Url,HasSubMenu,Description,CreatedDate,State)
Values(UUID(),4,'Nuestra Marca','products/brand',0,'Para mostrar las beneficios',CURDATE(),1);

/*Admin*/
insert into accountmenus(Id, MenuId, AccountId,CreatedDate,State)
Values(UUID(),'ac607e36-c882-11f0-bd30-6018952989f9','2e201fbe-a40c-414d-bf4a-77364cd8c10b',CURDATE(),1);
insert into accountmenus(Id, MenuId, AccountId,CreatedDate,State)
Values(UUID(),'1c5f42bb-c883-11f0-bd30-6018952989f9','2e201fbe-a40c-414d-bf4a-77364cd8c10b',CURDATE(),1);
insert into accountmenus(Id, MenuId, AccountId,CreatedDate,State)
Values(UUID(),'4d306a66-c883-11f0-bd30-6018952989f9','2e201fbe-a40c-414d-bf4a-77364cd8c10b',CURDATE(),1);

/*Usuario*/
insert into accountmenus(Id, MenuId, AccountId,CreatedDate,State)
Values(UUID(),'ac607e36-c882-11f0-bd30-6018952989f9','2c6e5099-7352-4881-b354-dfd2bdd156ef',CURDATE(),1);
insert into accountmenus(Id, MenuId, AccountId,CreatedDate,State)
Values(UUID(),'1c5f42bb-c883-11f0-bd30-6018952989f9','2c6e5099-7352-4881-b354-dfd2bdd156ef',CURDATE(),1);
insert into accountmenus(Id, MenuId, AccountId,CreatedDate,State)
Values(UUID(),'4d306a66-c883-11f0-bd30-6018952989f9','2c6e5099-7352-4881-b354-dfd2bdd156ef',CURDATE(),1);

