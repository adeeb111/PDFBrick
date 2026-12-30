// Choices that a tool's window and its brick in Workflow Studio both offer, written once, so the two always say and take
// the same. Read when shown, so they are in the chosen language.
import { t } from '../i18n/i18n';

type Choices = [string, string][];
export const turns = (): Choices => [['90', t('Clockwise, a quarter turn')], ['270', t('Anticlockwise, a quarter turn')], ['180', t('Upside down, a half turn')]];
export const watermarkPlaces = (): Choices => [['diagonal', t('Diagonal, centre')], ['center', t('Centre')], ['tile', t('Tiled across the page')], ['top', t('Top')], ['bottom', t('Bottom')]];
export const signPlaces = (): Choices => [['bottom-right', t('A box at the bottom right of the last page')], ['bottom-left', t('A box at the bottom left of the last page')], ['none', t('Not shown (the signature is still in the file)')]];
export const blankPlaces = (): Choices => [['end', t('One at the end')], ['start', t('One at the start')], ['each', t('One after every page (to print single-sided pages two-sided)')]];
export const bookletPapers = (): Choices => [['a4', 'A4'], ['letter', t('Letter')], ['a3', t('A3 (makes A4 pages)')], ['legal', t('Legal')]];
export const paperSizes = (): Choices => [['a4', 'A4'], ['letter', t('Letter')], ['legal', t('Legal')], ['a3', 'A3'], ['a5', 'A5']];
