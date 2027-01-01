export type V4Problem = 'parts' | 'range' | 'zero';
/** An IPv4 address as a 32-bit number, or why it is not one. */
export declare function v4(s: string): {
    n: number;
} | {
    bad: V4Problem;
    part?: string;
};
export declare const v4n: (s: string) => number | null;
export declare const v4s: (n: number) => string;
/** An IPv6 address as a 128-bit number, or null when it is not one. Takes "::", and a dotted IPv4 tail. */
export declare function v6(s: string): bigint | null;
/** An IPv6 address written the standard short way (RFC 5952): lower case, no leading zeros, the longest run of
 *  two or more zero groups as "::" (the first one when two runs are as long). */
export declare function v6short(n: bigint): string;
/** A data amount in bits, or a rate in bits per second. Bits are b, bytes are B. k M G T are powers of 1000 and
 *  Ki Mi Gi Ti powers of 1024. People write sizes in lower case ("a 4 gb file") meaning bytes, and rates in lower
 *  case ("50 mbps") meaning bits: both are read that way, and `guessed` says so. */
export interface Quantity {
    bits: number;
    rate: boolean;
    unit: string;
    guessed?: string;
}
export declare const QTY: RegExp;
export declare function quantity(num: string, pfx: string, base: string, per?: string): Quantity | null;
/** Every quantity in a text, in order. */
export declare function quantities(text: string): (Quantity & {
    text: string;
})[];
export declare const trim: (v: number, d?: number) => string;
/** Bits per second in the usual way: 6.25 MB/s is 50 Mbps. */
export declare function rateText(bps: number): string;
export declare function bytesRateText(bps: number): string;
export declare function sizeText(bits: number): string;
/** Seconds as "1 h 11 min", "11 min 12 s", "0.8 s". */
export declare function durationText(s: number): string;
/** A time in a text: "30 minutes", "2 h", "1.5 hours", "90 s", and every part of one said in parts ("2 hours 30
 *  minutes", "1.5h30m", "1 hour and 15 minutes"). */
export declare function seconds(text: string): number | null;
export type ThingKind = 'ipv4' | 'ipv4-cidr' | 'ipv6' | 'ipv6-cidr' | 'mac' | 'port' | 'interface' | 'rate' | 'size';
export interface Thing {
    kind: ThingKind;
    text: string;
    at: number;
    value: string;
}
/** The network things in a text, in the order they appear. Version numbers (2.9.6), dates and clock times are not
 *  addresses; a MAC is six pairs of hex (or three groups of four, Cisco-style). */
export declare function things(text: string): Thing[];
