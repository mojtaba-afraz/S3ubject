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

// `{{name, bidi}}`: names, paths and endpoints keep their own direction inside
// a sentence (a Latin bucket name in a Persian sentence, and the other way).
// (Same as `isolate` in lib/format, which imports this module.)
i18n.services.formatter?.add("bidi", (value) => (value == null || value === "" ? "" : `\u2068${String(value)}\u2069`));

export default i18n;
