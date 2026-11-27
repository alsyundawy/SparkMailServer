import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en.json";
import id from "./locales/id.json";

const storedLang =
  typeof window !== "undefined"
    ? window.localStorage.getItem("sparkmail_locale")
    : null;

const initialLang =
  storedLang === "id" || storedLang === "en" ? storedLang : "en";

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    id: { translation: id },
  },
  lng: initialLang,
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
