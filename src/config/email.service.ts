import nodemailer,{ Transporter } from 'nodemailer';

export interface SendMailOptions {
  to: string | string[];
  subject: string;
  htmlBody: string;
  textBody?: string;
  attachements?: Attachement[];
}

export interface Attachement {
  filename: string;
  path: string;
}


export class EmailService {

  private transporter: Transporter;
 

  constructor(
    private readonly mailerService:string,
    private readonly mailerEmail:string,
    private readonly sendEmailPassword:string,
    private readonly postToProvider: boolean
  ) {
    this.transporter =  nodemailer.createTransport( {
        service: mailerService,
        auth: {
          user: mailerEmail,
          pass: sendEmailPassword,
        }
      });
  }


  async sendEmail( options: SendMailOptions ): Promise<boolean> {

    const { to, subject, htmlBody, textBody, attachements = [] } = options;


    try {
      if ( !this.postToProvider ) return true;
      const sentInformation = await this.transporter.sendMail( {
        to: to,
        subject: subject,
        html: htmlBody,
        text: textBody,
        attachments: attachements,
      });
      return true;
    } catch ( error ) {
      console.error("[EmailService] No se pudo enviar el correo:", (error as Error).message);
      return false;
    }
  }
}