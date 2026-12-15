// Web Studio's page templates, as the Templates gallery and the Studio's start screen list them (a small module: the
// gallery shows them without loading the editor).
import { t } from '../i18n/i18n';

export const TEMPLATES = (): { id: string; name: string; what: string; icon: string }[] => [
  { id: 'landing', name: t('Product landing page'), what: t('A product, its features and a download button'), icon: '<path d="M4 5h16v10H4zM8 19h8M12 15v4"/>' },
  { id: 'portfolio', name: t('Portfolio'), what: t('Your work, a few words about you, and how to reach you'), icon: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>' },
  { id: 'business', name: t('Business and services'), what: t('Services, why choose you, and a contact form'), icon: '<path d="M4 20V8l8-4 8 4v12M9 20v-6h6v6"/>' },
  { id: 'event', name: t('Event or conference'), what: t('The day\'s talks, the speakers and how to register'), icon: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>' },
  { id: 'pricing', name: t('Pricing'), what: t('Plans side by side, and answers to common questions'), icon: '<path d="M4 9h16M4 15h16M9 4v16"/>' },
  { id: 'resume', name: t('Résumé'), what: t('Your experience and skills on one page that prints well'), icon: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-4 4-6 7-6s6 2 7 6"/>' },
  { id: 'help', name: t('Help article'), what: t('Steps to follow, topics beside them and a search box'), icon: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/>' },
  { id: 'blog', name: t('Blog article'), what: t('A long read that is easy on the eyes'), icon: '<path d="M6 4h12v16H6zM9 8h6M9 12h6M9 16h4"/>' },
  { id: 'soon', name: t('Coming soon'), what: t('A short promise and a sign-up for the opening day'), icon: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>' },
  { id: 'menu', name: t('Event or restaurant menu'), what: t('An evening to announce, and dishes with prices'), icon: '<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M16 3c-2 2-2 6 0 8v10"/>' },
];
