import { ref, computed, watch } from 'vue';
import { en } from '@/locales/en';
import { de } from '@/locales/de';
import { fr } from '@/locales/fr';
import { es } from '@/locales/es';
import { useSettingsStore } from '@/stores/settings';

export type Locale = 'en' | 'de' | 'fr' | 'es';

const SUPPORTED_LOCALES: Locale[] = ['en', 'de', 'fr', 'es'];
const isSupportedLocale = (value: unknown): value is Locale => typeof value === 'string' && SUPPORTED_LOCALES.includes(value as Locale);

const messages = { en, de, fr, es };

// Detect default locale
const getBrowserLocale = (): Locale => {
  if (typeof navigator === 'undefined') return 'en';
  const lang = (navigator.language || (navigator as any).userLanguage || 'en').toLowerCase();
  if (lang.startsWith('de')) return 'de';
  if (lang.startsWith('fr')) return 'fr';
  if (lang.startsWith('es')) return 'es';
  return 'en';
};

const savedLocale = localStorage.getItem('jotter-lang');
const currentLocale = ref<Locale>(isSupportedLocale(savedLocale) ? savedLocale : getBrowserLocale());

export function useI18n() {
  let settingsStore: any = null;
  try {
    settingsStore = useSettingsStore();
  } catch {
    // Pinia not yet initialized or in a non-component test context
  }

  const locale = computed({
    get: () => {
      if (settingsStore && isSupportedLocale(settingsStore.language)) {
        return settingsStore.language;
      }
      return currentLocale.value;
    },
    set: (value: Locale) => {
      currentLocale.value = value;
      localStorage.setItem('jotter-lang', value);
      if (settingsStore) {
        settingsStore.language = value;
      }
    },
  });

  if (settingsStore) {
    watch(
      () => settingsStore.language,
      (newLang) => {
        if (isSupportedLocale(newLang)) {
          if (currentLocale.value !== newLang) {
            currentLocale.value = newLang;
            localStorage.setItem('jotter-lang', newLang);
          }
        }
      },
      { immediate: true }
    );
  }

  const resolveMessage = (lang: Locale, keys: string[]): string | null => {
    let curr: any = messages[lang];
    for (const k of keys) {
      if (curr && typeof curr === 'object' && k in curr) {
        curr = curr[k];
      } else {
        return null;
      }
    }
    return typeof curr === 'string' ? curr : null;
  };

  const t = (key: string, params?: Record<string, string | number>): string => {
    const keys = key.split('.');
    const activeLocale = locale.value;

    let value: string | null = resolveMessage(activeLocale, keys);

    // Fallback to English if not found or empty in active locale
    if ((value === null || value === undefined) && activeLocale !== 'en') {
      value = resolveMessage('en', keys);
    }

    if (typeof value === 'string') {
      return interpolate(value, params);
    }
    return key;
  };

  const interpolate = (text: string, params?: Record<string, string | number>): string => {
    if (!params) return text;
    return text.replace(/{(\w+)}/g, (_, name) => {
      return params[name] !== undefined ? String(params[name]) : `{${name}}`;
    });
  };

  const tBucket = (name: string, fallback?: string): string => {
    const key = 'buckets.' + name;
    const translated = t(key);
    return translated !== key ? translated : fallback || name;
  };

  return {
    locale,
    t,
    tBucket,
  };
}
export type TranslateFn = ReturnType<typeof useI18n>['t'];
export type LocaleRef = ReturnType<typeof useI18n>['locale'];
export { messages };
