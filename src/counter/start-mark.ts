// The start screen's button for the print counter, there once one is set up: that it is running, and how many are waiting.
import { t } from '../i18n/i18n';
import { counterOpen, counterSet, counterWaiting } from './shop';
export function mark() { const b = document.querySelector<HTMLElement>('.stright [data-counter]'), n = b?.querySelector('small'); if (b) b.hidden = !counterSet(); if (n) n.textContent = counterOpen() ? t('Open, {n} waiting', { n: counterWaiting() }) : ''; }
