import type { Source } from './form';
import type { Row } from '../library/learn';
/** A row as one line. */
export declare const rowSaid: ([, cells]: Row) => string;
export declare function read(): Source & {
    look: Source['find'];
    seek: Source['find'];
};
