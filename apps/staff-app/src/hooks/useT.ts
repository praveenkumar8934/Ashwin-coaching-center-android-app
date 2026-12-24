import { useAuthStore } from "@/store/authStore";
import { dictionaries, type TranslationKey } from "@/i18n/translations";

export function useT() {
  const locale = useAuthStore((s) => s.locale);
  const dict = dictionaries[locale];
  return (key: TranslationKey): string => dict[key] ?? dictionaries.en[key] ?? key;
}
