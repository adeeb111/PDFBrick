/** Today for the person at this PC, as YYYY-MM-DD (toISOString gives the day in London, tomorrow on an evening in Ottawa). */
export const todayHere = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
