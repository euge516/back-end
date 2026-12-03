import { Request, Response } from "express";
import { UserRepository } from "../../domain/repositories/user-repository";
import { CreateUserDto } from "../../domain/dtos/user/create-user.dto";
import { CreateUser, DeleteUser, GetUser, GetUsers, UpdateUser, UpdateUserDto } from "../../domain";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/library";
import { ErrorSpecific } from "../../helpers";
import { CustomError } from "../../helpers/error/custom.error";
import { registerSchema } from "../../domain/validation/register.schema";


export class UserController{

    //** DI */
    constructor(
        private readonly Repository: UserRepository
    ){}

    public getUsers = (req:Request, res:Response) =>{
        new GetUsers( this.Repository )
        .execute()
        .then( todos => res.json( todos ))
        .catch ( error =>  {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public get = (req:Request, res:Response) =>{
        const id = req.params.id;
        new GetUser( this.Repository )
        .execute( id )
        .then( todo => res.json(todo) )
        .catch ( error =>  {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public post = (req:Request, res:Response) =>{
        
    // Registro público: validación estricta; el rol lo asigna el backend (COMPRADOR), nunca el cliente.
        const parsed = registerSchema.safeParse(req.body);
        if ( !parsed.success )
            return res.status(400).json({ message: parsed.error.issues.map(i => i.message).join('; '), issues: parsed.error.issues });

        const [error, createuserDto] = CreateUserDto.create(parsed.data);
        if ( error ) return res.status(400).json(error);

       new CreateUser( this.Repository )
       .execute( createuserDto!,createuserDto?.auth! )
       .then( todo => res.status(201).json(todo) )
       .catch ( error =>  {
            if ( error instanceof CustomError )
                return res.status(error.statusCode).json({ message: error.message });
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public put = (req:Request, res:Response) =>{
        const Id = req.params.id;
const id = req.params.id;  
console.log('ID recibido:', id, '| Primer carácter:', id.charAt(0));  
console.log('Objeto combinado:', {...req.body, id})
        const [error, updateTodoDto] = UpdateUserDto.update({...req.body, Id});
        if ( error ) return res.status(400).json(error);
     
        new UpdateUser( this.Repository )
        .execute( updateTodoDto! )
        .then( todo => res.json(todo) )
        .catch ( error =>  {
            console.log('Error capturado en el controlador:', error);
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public delete = (req:Request, res:Response) =>{
        const id = req.params.id;
     
        new DeleteUser( this.Repository )
        .execute( id! )
        .then( todo => res.json(todo) )
        .catch ( error =>  {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }
}