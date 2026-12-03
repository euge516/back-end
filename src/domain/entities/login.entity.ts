
export class LoginEntity{
    constructor(
        public readonly token:string,
        public readonly UserName: string,
        public readonly Role?: string,
        public readonly User?: { Id: string; FirstName: string; LastName: string; Email: string }
    ){ }

    static fromObject(object:{[key:string]:any}){
        const{ token, UserName} = object;

        return new LoginEntity( token,UserName);
    }
}