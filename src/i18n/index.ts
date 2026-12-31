import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "@/locales/en.json";

/** Languages the UI ships with; Persian (fa, RTL) arrives in S3UB-21. */
export const LANGUAGES = {
  en: { label: "English", dir: "ltr" as const },
};

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
