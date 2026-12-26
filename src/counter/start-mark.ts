// The start screen's button for the print counter says that it is running, and how many are waiting.
import { t } from '../i18n/i18n';
import { counterOpen, counterWaiting } from './shop';
export function mark() { const n = document.querySelector<HTMLElement>('[data-counter] small'); if (n) n.textContent = counterOpen() ? t('Open, {n} waiting', { n: counterWaiting() }) : ''; }
