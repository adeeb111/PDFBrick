// The one-line tool descriptions (about.ts, which has no imports) as this app shows them: in the chosen language, and
// right for the system it runs on.
import { onLinux } from '../core/system';
import { t } from '../i18n/i18n';

export const aboutWords = (english: string) =>
  onLinux() && english === 'Turn a saved web page (.html) into a PDF. Windows app only.' ? t('Turn a saved web page (.html) into a PDF.') : t(english);
