import { envs } from '../config/envs';

/**
 * Fechas "de negocio": todo lo que el Dashboard llama "hoy", "ayer" u "hora pico" se calcula en
 * BUSINESS_TZ (no en la zona del servidor ni la del navegador). En BD siempre se guarda UTC.
 */

const partsFormatter = (tz: string) => new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** Diferencia (ms) entre la hora local de `tz` y UTC en el instante `date`. */
function tzOffsetMs(date: Date, tz: string): number {
    const p = Object.fromEntries(partsFormatter(tz).formatToParts(date).map(x => [x.type, x.value]));
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** 'YYYY-MM-DD' de `date` en la zona del negocio. */
export function localDateKey(date: Date, tz = envs.BUSINESS_TZ): string {
    const p = Object.fromEntries(partsFormatter(tz).formatToParts(date).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
}

/** Hora (0-23) de `date` en la zona del negocio. */
export function localHour(date: Date, tz = envs.BUSINESS_TZ): number {
    const p = partsFormatter(tz).formatToParts(date).find(x => x.type === 'hour');
    return p ? +p.value % 24 : 0;
}

/** Inicio (UTC) del día local `YYYY-MM-DD`. */
export function startOfLocalDay(key: string, tz = envs.BUSINESS_TZ): Date {
    const [y, m, d] = key.split('-').map(Number);
    const guess = new Date(Date.UTC(y, m - 1, d));
    return new Date(guess.getTime() - tzOffsetMs(guess, tz));
}

/** Suma `days` a una clave 'YYYY-MM-DD' (calendario, sin depender de zona). */
export function addDaysKey(key: string, days: number): string {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const isDateKey = (v: unknown): v is string =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export interface DateRange {
    fromKey: string; toKey: string;   // días locales, ambos inclusive
    from: Date; to: Date;             // [from, to) en UTC
    days: number;
}

/** Rango [fromKey, toKey] inclusive → instantes UTC. Sin parámetros: hoy. */
export function buildRange(fromKey?: unknown, toKey?: unknown, tz = envs.BUSINESS_TZ): DateRange {
    const today = localDateKey(new Date(), tz);
    const f = isDateKey(fromKey) ? fromKey : today;
    const t = isDateKey(toKey) ? toKey : f;
    const [a, b] = f <= t ? [f, t] : [t, f];
    const from = startOfLocalDay(a, tz);
    const to = startOfLocalDay(addDaysKey(b, 1), tz);
    return { fromKey: a, toKey: b, from, to, days: Math.round((to.getTime() - from.getTime()) / 86_400_000) };
}

/** Período inmediatamente anterior de la misma longitud (para comparar contra "ayer"). */
export function previousRange(r: DateRange, tz = envs.BUSINESS_TZ): DateRange {
    return buildRange(addDaysKey(r.fromKey, -r.days), addDaysKey(r.fromKey, -1), tz);
}
