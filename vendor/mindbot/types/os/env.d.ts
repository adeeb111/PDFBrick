import type { Host } from '../host';
export interface Machine {
    os?: string;
    version?: string;
    arch?: string;
    cpus?: number;
    cpuModel?: string;
    /** bytes */
    memTotal?: number;
    memFree?: number;
    /** this app's own memory, bytes */
    selfMem?: number;
    /** seconds since the machine started */
    uptime?: number;
    battery?: {
        level: number;
        charging: boolean;
    };
    processes?: {
        name: string;
        pid: number;
        mem?: number;
        cpu?: number;
    }[];
    disks?: {
        path: string;
        total: number;
        free: number;
    }[];
    /** where the figures came from */
    from: 'host' | 'browser' | 'node';
    /** browser figures are rough: deviceMemory is rounded to a power of two and capped at 8 GB */
    rough?: boolean;
}
/** The machine now (kept for 30 seconds: asking the OS is not free). */
export declare function machine(host?: Host): Promise<Machine | null>;
/** The last machine seen, without asking again (null when never asked). */
export declare const lastMachine: () => Machine | null;
export declare const forgetMachine: () => void;
export { pressure } from './pressure';
/** A question about this machine, answered from what can be seen; null when it isn't one. */
export declare function askMachine(text: string, host?: Host): Promise<{
    text: string;
    note: string;
} | null>;
