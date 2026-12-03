import { bcryptAdapter } from "../../config/bcrypt.adapter";
import { ROLES } from '../../config/roles';
import { defaultSelectionsForRole, replaceAccountMenus } from '../../domain/menu-access/menu-access';
import { EmailService } from "../../config/email.service";
import { envs } from "../../config/envs";
import { JwtAdapter } from "../../config/jwt.adapter";
import { prisma } from "../../data";
import {
  UserDatasource,
  RegisterAuthDto,
  CreateUserDto,
  UpdateUserDto,
  LoginEntity,
} from "../../domain";
import { UserEntity } from "../../domain/entities/user.entity";
import { ErrorSpecific } from "../../helpers";
import { CustomError } from "../../helpers/error/custom.error";

export class UserDataSourceInfra implements UserDatasource {
  constructor(private readonly emailService: EmailService) {}
  async create(createuserDto: CreateUserDto,auth: RegisterAuthDto): Promise<LoginEntity> {
   try {
     return await prisma.$transaction(async (tx) => {
       const existUser = await tx.users.findFirst({
         where: { Email: createuserDto.Email },
         select: { Email: true },
       });
       if (existUser) throw CustomError.badRequest("Ya existe una cuenta con ese email");

       // El rol NUNCA viene del cliente: todo registro público es COMPRADOR.
       const role = await tx.roles.findFirst({ where: { Name: ROLES.COMPRADOR, State: 1 } });
       if (!role) throw CustomError.internalServer("Rol COMPRADOR no configurado (ejecutá el seed)");
       const roleId = role.Id;

       const existAccount = await tx.accounts.findFirst({ where: { UserName: auth.UserName }, select: { Id: true } });
       if (existAccount) throw CustomError.badRequest("Ese nombre de usuario ya está en uso");

       let pass = bcryptAdapter.has(auth.UserPass);
       const User = await tx.users.create({
         data: {
           FirstName: createuserDto.FirstName,
           LastName: createuserDto.LastName,
           State: 1,
           PhoneNumber: createuserDto.Phone,
           Email: createuserDto.Email,
           CreatedDate: new Date(Date.now()),          
           Addresses: {
             create: [
               {
                 Between: createuserDto.Address.BetweenStreet,
                 CreatedDate: new Date(Date.now()),
                 Country: createuserDto.Address.Country,
                 Province: createuserDto.Address.Province,
                 Location: createuserDto.Address.Location,
                 Number: createuserDto.Address.StreetNumber,
                 Street: createuserDto.Address.Street,
               },
             ],
           },
         },
       });
       let account = await tx.accounts.create({
        data:{
            UserId:User.Id,
            UserName: auth.UserName,
            RoleId: roleId!,
            State: 1,
            UserPass: pass,
            CreatedDate: new Date(Date.now()),
            EmailValidated: false,
          }
       });

       // Menús por defecto del comprador, en la misma transacción.
       await replaceAccountMenus(tx, account.Id, await defaultSelectionsForRole(tx, ROLES.COMPRADOR));
       //* JWT <----- Para mantener la autencation

       const token: any = await JwtAdapter.generateToken({
         Id:account.Id,
         UserId: User.Id,
         RoleId: roleId,
         UserName: auth.UserName,
         Email: User.Email,
         Role: role?.Name,
       });

       await this.sendEmailValidattionLink(
         token,
         User.Email,
         User.FirstName + " " + User.LastName
       );

       return {
         UserName: auth.UserName,
         token: token,
         Role: role.Name,
         User: { Id: User.Id, FirstName: User.FirstName, LastName: User.LastName, Email: User.Email },
       };
     });
   } catch (error) {
    console.error("Transaccion fallido: ", error)
     throw error;
   } finally {
     await prisma.$disconnect();
   }
  }

async getAll(): Promise<UserEntity[]> {  
  const users = await prisma.users.findMany({  
    where: {
      State: 1
    },
    include: {  
      Accounts: {  
        include: {  
          Role: true  
        }  
      },  
      Addresses: true  
    }  
  });  
  return users.map((user) => UserEntity.fromObject(user));  
}
  async findById(id: string): Promise<UserEntity> {
    const user = await prisma.users.findFirst({
      include: {
        Accounts: true,
        Addresses: true,
      },
      where: {
        Id: id,
      },
      
    });

    if (!user) throw ErrorSpecific.ErrorEmpty(`Id usuario:  ${id} no encontrado`);
    return UserEntity.fromObject(user);
  }

  async updateById(updateUserDto: UpdateUserDto): Promise<UserEntity> {
    console.log('ID en datasource:', updateUserDto.Id);  
  console.log('updateUserDto.Values:', updateUserDto.Values);  
  await this.findById(updateUserDto.Id);  
  const updateData: any = { ...updateUserDto.Values };  
    
  if (updateData.Accounts?.update?.data?.UserPass === '') {  
    delete updateData.Accounts.update.data.UserPass;  
  }  
  
  const updatedContact = await prisma.users.update({  
    where: { Id: updateUserDto.Id },  
    data: updateData,  
  });  
  
  return UserEntity.fromObject(updatedContact);  
}

  async deleteById(id: string): Promise<UserEntity> {
    let user = await this.findById(id);

    if (!user) throw CustomError.badRequest("No existe ese usuario");

    const deletecontact = await prisma.users.update({
      where: {
        Id: id,
      },
      data: {
        State: 2,
        FinalDate: new Date(Date.now()),
        Accounts: {
          updateMany: {
            where: {
              UserId: id,
            },
            data: {
              State: 2,
              FinalDate: new Date(Date.now()),
              EmailValidated: false,
            },
          },
        },
      },
      include: {
        Accounts: true,
      },
    });

    return UserEntity.fromObject(deletecontact);
  }

  private sendEmailValidattionLink = async (
    token: string,
    email:string,
    fullName: string
  ) => {
    // const token = await JwtAdapter.generateToken({ email });

    if (!token) throw CustomError.internalServer("Error getting token");
    const link = `${envs.WEBSERVICE_URL}/${envs.APP_API_VERSION}/auth/validate-email/${token}`;
    const html = `
           <div class="container">
                <img src="https://emprenderconactitud.com/img/nety.png" alt="Logo" style="height: 100px; margin: 0 auto 20px; display: block;">
                <h1 class="header">¡Ya casi estás listo/a!</h1>
                <p>Hola, ${fullName}:</p>
                <p>Para completar la registración de tu cuenta y comenzar a disfrutar de los beneficios de [Nombre de la Plataforma], necesitamos confirmar que tenemos tu dirección de correo electrónico correcta.</p>
                <a href="${link}" class="button">Verificar correo electrónico</a>
                <p class="footer">Si tienes alguna pregunta o necesitas asistencia, no dudes en ponerte en contacto con nuestro equipo de soporte.</p>
                <p class="footer">Atentamente,</p>
                <p class="footer">Equipo de soporte</p>
            </div>
        `;
    const option = {
      to: email,
      subject: "Validate your email",
      htmlBody: html,
    };

    const isSent = await this.emailService.sendEmail(option);
    if (!isSent) throw CustomError.internalServer("Error sending email");
    return true;
  };
}