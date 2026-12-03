import { Request, Response } from "express";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/library";
import { ErrorSpecific } from "../../helpers";
import { StripeService } from "../../services/service/stripeservice";


export class PaymentController{

    //** DI */
    constructor(){}

    public createPaymentIntent = (req:Request, res:Response) =>{
        new StripeService().createPaymentIntent( req.body )
        .then( todos => res.json( todos ))
        .catch ( error => {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public createCheckoutSession = (req:Request, res:Response) =>{
        const id = req.params.id;
       new StripeService().createCheckoutSession( req.body )
        .then( todo => res.json(todo) )
        .catch ( error => {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public createProduct = (req:Request, res:Response) =>{

       new StripeService().createProduct( req.body )
       .then( todo => res.json(todo) )
       .catch ( error => {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public retrievePaymentIntent = (req:Request, res:Response) =>{
     
        new StripeService().retrievePaymentIntent( req.body )
        .then( todo => res.json(todo) )
        .catch ( error => {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public confirmPayment = async (req:Request, res:Response) =>{     
        await new StripeService().confirmPayment(  req.body.paymentIntentId )
        .then( todo => res.json(todo) )
        .catch ( error => {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public refundPayment = (req:Request, res:Response) =>{
        const id = req.params.id;
     
        new StripeService().refundPayment(  req.body )
        .then( todo => res.json(todo) )
        .catch ( error => {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }

    public createCustomer = (req:Request, res:Response) =>{
        const id = req.params.id;
     
        new StripeService().createCustomer(  req.body )
        .then( todo => res.json(todo) )
        .catch ( error => {
            if( error instanceof PrismaClientKnownRequestError)
                return ErrorSpecific.ErrorDB( error );
            return res.status(404).json({ error })}
        );
    }
}