/* Time limits for the offline OCR reader (tesseract.js in a worker): a model that never loads, or a page it never
   finishes, ends the reading with an error instead of waiting for ever; the stuck worker is shut down. Generous, for a
   slow PC and a 12-megapixel page. */
import { within } from '../core/time-limit';
import { t } from '../i18n/i18n';

export const OCR_START_MS = 180_000;
export const OCR_PAGE_MS = 300_000;

type Stoppable = { terminate: () => Promise<unknown> };

/** The reader being started, or a time-limit error; one that starts after its time is shut down when it does. */
export function startLimited<T extends Stoppable>(starting: Promise<T>): Promise<T> {
  return within(starting, OCR_START_MS, t('Starting the text reader'), () => void starting.then(w => w.terminate()).catch(() => {}));
}

/** One reading by `worker`, or a time-limit error; the worker is shut down when it runs out (it is stuck). */
export function readLimited<R>(worker: Stoppable, reading: Promise<R>): Promise<R> {
  return within(reading, OCR_PAGE_MS, t('Reading a page'), () => void worker.terminate().catch(() => {}));
}
