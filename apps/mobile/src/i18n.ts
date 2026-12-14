import { ref } from 'vue';
import { en, type MessageKey } from './locales/en';
import { de } from './locales/de';
import { fr } from './locales/fr';
import { es } from './locales/es';

export type { MessageKey };

const messages: Record<string, Record<MessageKey, string>> = { en, de, fr, es };

export const systemLocale = () => {
  const lang = typeof navigator !== 'undefined' ? navigator.language?.toLowerCase() : '';
  if (lang?.startsWith('de')) return 'de';
  if (lang?.startsWith('fr')) return 'fr';
  if (lang?.startsWith('es')) return 'es';
  return 'en';
};

export const locale = ref(systemLocale());

export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  const text = (messages[locale.value] ?? en)[key] ?? en[key];
  return text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
}

export function useI18n() {
  return { t, locale };
}
