// Web Studio's page templates, as the Templates gallery and the Studio's start screen list them (a small module: the
// gallery shows them without loading the editor).
import { t } from '../i18n/i18n';

export const TEMPLATES = (): { id: string; name: string; what: string; icon: string }[] => [
  { id: 'landing', name: t('Product landing page'), what: t('A product, its features and a download button'), icon: '<path d="M4 5h16v10H4zM8 19h8M12 15v4"/>' },
  { id: 'portfolio', name: t('Portfolio'), what: t('Your work, a few words about you, and how to reach you'), icon: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>' },
  { id: 'business', name: t('Business and services'), what: t('Services, why choose you, and a contact form'), icon: '<path d="M4 20V8l8-4 8 4v12M9 20v-6h6v6"/>' },
  { id: 'menu', name: t('Event or restaurant menu'), what: t('An evening to announce, and dishes with prices'), icon: '<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M16 3c-2 2-2 6 0 8v10"/>' },
];
