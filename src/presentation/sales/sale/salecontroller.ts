import { map } from 'rxjs';

import { PrismaClientKnownRequestError } from "@prisma/client/runtime/library";
import { Request, Response } from "express";
import { CreateSaleDetailDto, CreateSaleDto, SaleRepository, UpdateSaleDto  } from "../../../domain";
import { ErrorSpecific } from "../../../helpers";
import { GetAll } from "../../../domain/use-case/sale/sale/get-sales";
import { Get } from "../../../domain/use-case/sale/sale/get-sale";
import { Create } from "../../../domain/use-case/sale/sale/create-sale";
import { Update } from "../../../domain/use-case/sale/sale/update-sale";
import { Delete } from "../../../domain/use-case/sale/sale/delete-sale";
import { CreateCheckoutSessionRequest } from "../../../services/service";
import { StripeService } from "../../../services/service/stripeservice";
import { envs } from "../../../config/envs";

export class SaleController {
    constructor(
        private readonly Repository: SaleRepository
    ){}
    
        public getAll = (req:Request, res:Response) =>{
            new GetAll( this.Repository )
            .execute( )
            .then( todos => res.json( todos ))
            .catch ( error =>  {
                if( error instanceof PrismaClientKnownRequestError)
                    return ErrorSpecific.ErrorDB( error );
                return res.status(404).json({ error })}
            );
        }
    
        public get = (req:Request, res:Response) =>{
            const id = req.params.id;
            new Get( this.Repository )
            .execute( id )
            .then( todo => res.json(todo) )
            .catch ( error =>  {
                if( error instanceof PrismaClientKnownRequestError)
                    return ErrorSpecific.ErrorDB( error );
                return res.status(404).json({ error })}
            );
        }
    
        public post = async (req:Request, res:Response) =>{
            let chk:CreateCheckoutSessionRequest ={
                successUrl: envs.SUCCESS_URL,
                cancelUrl: envs.CANCEL_URL,
                customerEmail: req.body.customerEmail,
                priceId: req.body.priceId != undefined ? req.body.priceId: 'price_1MotwRLkdIwHu7ixYcPLm5uZ',
                quantity: req.body.quantity || 1,
                products: req.body.products || [],
                metadata: req.body.products.reduce((acc:any, item:any, idx:any) => {
                    acc[`product_${idx + 1}_id`] = item.ProductId;
                    acc[`product_${idx + 1}_name`] = item.Nombre;
                    acc[`product_${idx + 1}_quantity`] = item.Quantity;
                    return acc;
                }, {} as Record<string, string>)
            };
            // let stripe = new StripeService().createCheckoutSession( chk );
            let intent = await new StripeService().createPaymentIntent( 
                { 
                    amount: req.body.Total * 100 || 1000, 
                    currency: 'usd',
                    metadata :req.body.products.reduce((acc:any, item:any, idx:any) => {
                    acc[`product_${idx + 1}_id`] = item.ProductId;
                    acc[`product_${idx + 1}_name`] = item.Nombre;
                    acc[`product_${idx + 1}_quantity`] = item.Quantity;
                    return acc;
                }, {} as Record<string, string>)
                } );
            let account:any = req;
            let AccountId = account.userlogin.Id;
            let InvoiceCode = req.body.InvoiceCode || this.getRandomInteger(1,100).toString();  
            
            let dto:CreateSaleDto = {
                AccountId: AccountId,
                InvoiceCode: InvoiceCode,
                IsOnline: true,
                Total: req.body.Total || 0,
                FinalizeSale: true,
                SaleType: 'Online',
                Detail: req.body.products.Detail.map((item: any) => {
                    return {
                        ProductId: item.ProductId,
                        Quantity: item.Quantity,
                        Price: item.Price,
                        SubCategoryId: item.SubCategoryId,
                        Profit: ((Number(item!.Price)) * item!.Quantity) - ((Number((item.PurchasePrice) || 0))),
                    };
                }
                    /*{
                        SaleId: '',
                        ProductId: req.body.products[0]?.ProductId || '',
                        Quantity: req.body.products[0]?.Quantity || 3,
                        Price: req.body.products[0]?.Price || 200,
                        SubCategoryId: req.body.products[0]?.SubCategoryId || '',
                        values: req.body.products[0]?.values || [],
                    },*/
                    ,
                    /*{
                        SaleId: '',
                        ProductId: req.body.products[0]?.ProductId || '',
                        Quantity: req.body.products[0]?.Quantity || 3,
                        Price: req.body.products[0]?.Price || 200,
                        SubCategoryId: req.body.products[0]?.SubCategoryId || '',
                        values: req.body.products[0]?.values || [],
                    },*/
                   ),
                values: req.body.products[0]?.values || [],
            };
            const [error, Dto] = CreateSaleDto.create(dto);
            if ( error ) return res.status(400).json(error);
    
           new Create( this.Repository )
           .execute( Dto! )
           .then( todo => {
                return res.json({
                    Sale:todo,
                    Stripe: intent                    
                });
            })
           .catch ( error =>  {
                if( error instanceof PrismaClientKnownRequestError)
                    return ErrorSpecific.ErrorDB( error );
                return res.status(404).json({ error })}
            );
        }
        getRandomInteger(min: number, max: number): number {
            return Math.floor(Math.random() * (max - min + 1)) + min; // Returns an integer between min (inclusive) and max (inclusive)
        }
        public put = (req:Request, res:Response) =>{
    
            const id = +req.params.id;
    
            const [error, Dto] = UpdateSaleDto.create({...req.body, id});
            if ( error ) return res.status(400).json(error);
         
            new Update( this.Repository )
            .execute(id.toString(),Dto! )
            .then( todo => res.json(todo) )
            .catch ( error =>  {
                if( error instanceof PrismaClientKnownRequestError)
                    return ErrorSpecific.ErrorDB( error );
                return res.status(404).json({ error })}
            );
        }
    
        public delete = (req:Request, res:Response) =>{
            const id = req.params.id;
         
            new Delete( this.Repository )
            .execute( id! )
            .then( todo => res.json(todo) )
            .catch ( error =>  {
                if( error instanceof PrismaClientKnownRequestError)
                    return ErrorSpecific.ErrorDB( error );
                return res.status(404).json({ error })}
            );
        }


}