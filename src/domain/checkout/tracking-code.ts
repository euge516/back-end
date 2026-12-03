import { randomInt } from 'crypto';

// Sin caracteres ambiguos (0/O, 1/I/L) para poder dictarlo por teléfono.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Código de seguimiento con formato PND-XXXXXXXX (criptográficamente aleatorio). */
export function generateTrackingCode(length = 8): string {
    let code = '';
    for (let i = 0; i < length; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    return `PND-${code}`;
}

export const TRACKING_CODE_REGEX = /^PND-[A-HJKMNP-Z2-9]{8}$/;
