// Technikprofil im Radar: Auswahlwerte + Bezeichnungen für Scan-Ergebnis und
// Handkorrektur. Reines Modul ohne DB-Zugriff (auch im Client nutzbar).

export const PLATFORM_OPTIONS = [
    ['shopware6', 'Shopware 6'], ['shopware5', 'Shopware 5'], ['shopware', 'Shopware (Version unklar)'],
    ['shopify', 'Shopify'], ['woocommerce', 'WooCommerce'], ['magento', 'Magento'], ['oxid', 'Oxid'],
    ['custom', 'Eigenentwicklung / anderes System'], ['unbekannt', 'unbekannt (kein Shop erkennbar)'],
];

export const FRONTEND_OPTIONS = [
    ['twig_storefront', 'Twig-Storefront (Standard)'], ['headless_next', 'Headless – Next.js/React'],
    ['headless_vue', 'Headless – Vue/Nuxt'], ['pwa', 'PWA / Shopware Frontends'],
    ['headless_andere', 'Headless – anderes Framework'], ['unklar', 'unklar'],
];

export const THEME_OPTIONS = [
    ['standard', 'Standard-Theme'], ['gekauft', 'Gekauftes Store-Theme'],
    ['custom', 'Eigenes / individuelles Theme'], ['unklar', 'unklar'],
];

const values = (opts) => opts.map(([v]) => v);
export const PLATTFORMEN = values(PLATFORM_OPTIONS);
export const FRONTENDS = values(FRONTEND_OPTIONS);
export const THEMES = values(THEME_OPTIONS);

const labelOf = (opts) => (v) => opts.find(([val]) => val === v)?.[1] || v || '';
export const platformLabel = labelOf(PLATFORM_OPTIONS);
export const frontendLabel = labelOf(FRONTEND_OPTIONS);
export const themeLabel = labelOf(THEME_OPTIONS);
