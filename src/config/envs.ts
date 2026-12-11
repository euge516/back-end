import 'dotenv/config';
import { get } from 'env-var';

export const envs ={

    PORT: get('PORT').required().asPortNumber(),
    PUBLIC_PATH: get('PUBLIC_PATH').default('public').asString(),
    APP_API_VERSION: get('APP_API_VERSION').default('v1').asString(),  
    JWT_SEED:get('JWT_SEED').default('28af4a68-0626-431c-b1b5-6eaf8c81cb99').asString(),

    MAILER_SERVICE:get('MAILER_SERVICE').required().asString(),
    MAILER_EMAIL:get('MAILER_EMAIL').required().asString(),
    MAILER_SECRET_KEY:get('MAILER_SECRET_KEY').required().asString(),
    SEND_EMAIL:get('SEND_EMAIL').default('false').asBool(), 
    WEBSERVICE_URL:get('WEBSERVICE_URL').required().asString(), 

    CLOUD_NAME: get('CLOUD_NAME').required().asString(),
    CLOUDINARY_API_KEY: get('CLOUDINARY_API_KEY').required().asString(),    
    CLOUDINARY_API_SECRET: get('CLOUDINARY_API_SECRET').required().asString(),
    CLOUDINARY_UPLOAD_PRESET: get('CLOUDINARY_UPLOAD_PRESET').required().asString(),
    CLOUD_URL: get('CLOUD_URL').required().asString(),
    VERSION: get('VERSION').default('v1').asString(),   
    BASE_UPLOAD_PRESET: get('BASE_UPLOAD_PRESET').required().asString(),

    STRIPE_SECRET_KEY: get('STRIPE_SECRET_KEY').required().asString(),
    STRIPE_PUBLIC_KEY: get('STRIPE_PUBLIC_KEY').required().asString(),
    // Secreto de firma del webhook (whsec_...). Opcional: sin él el endpoint rechaza todo.
    STRIPE_WEBHOOK_SECRET: get('STRIPE_WEBHOOK_SECRET').default('').asString(),
    SUCCESS_URL: get('SUCCESS_URL').default('http://localhost:4200/success.html').asString(),
    CANCEL_URL: get('CANCEL_URL').default('http://localhost:4200/cancel.html').asString(),

    CURRENCY: get('CURRENCY').default('ars').asString(),
    TAX_RATE: get('TAX_RATE').default('0.21').asFloat(),
    SHIPPING_FLAT: get('SHIPPING_FLAT').default('1500').asFloat(),
    FREE_SHIPPING_THRESHOLD: get('FREE_SHIPPING_THRESHOLD').default('50000').asFloat(),
    /** Monto mínimo a cobrar con tarjeta (Stripe exige ~US$0,50): los puntos no pueden bajar el cobro de ahí. */
    MIN_ONLINE_CHARGE: get('MIN_ONLINE_CHARGE').default('1500').asFloat(),
    /** Zona horaria del negocio: define qué es "hoy" y las horas pico del Dashboard. */
    BUSINESS_TZ: get('BUSINESS_TZ').default('America/Argentina/Buenos_Aires').asString(),
    /** Stock total por producto: <= LOW es "bajo", <= CRITICAL es "crítico". */
    LOW_STOCK_THRESHOLD: get('LOW_STOCK_THRESHOLD').default('10').asInt(),
    CRITICAL_STOCK_THRESHOLD: get('CRITICAL_STOCK_THRESHOLD').default('3').asInt(),
    FRONTEND_URL: get('FRONTEND_URL').default('http://localhost:4200').asString(),

}