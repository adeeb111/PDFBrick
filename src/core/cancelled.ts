/** Thrown when the person pressed Cancel; callers say "Stopped" rather than reporting an error. */
export class Cancelled extends Error { constructor() { super('cancelled'); } }
