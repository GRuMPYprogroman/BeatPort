import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { Button } from "./components/ui/button";
import { en, ru } from "./strings";
import { translateMessage } from "./messages";
type Language = "ru" | "en";
const Locale = createContext<{
  language: Language;
  switchTo: (language: Language) => void;
}>({ language: "ru", switchTo: () => {} });
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, switchTo] = useState<Language>(() => {
    try {
      return localStorage.getItem("language") === "en" ? "en" : "ru";
    } catch {
      return "ru";
    }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem("language", language);
    } catch {}
  }, [language]);
  return (
    <Locale.Provider value={{ language, switchTo }}>{children}</Locale.Provider>
  );
}
export function useLocale() {
  const { language } = useContext(Locale);
  return {
    language,
    t: language === "en" ? en : ru,
    message: language === "en" ? translateMessage : (s: string) => s,
  };
}
export function LanguageSwitch() {
  const { language, switchTo } = useContext(Locale);
  const nextLanguage = language === "ru" ? "en" : "ru";
  const label = nextLanguage === "en" ? "Switch to English" : "Переключить на русский";
  return (
    <Button
      size="icon"
      variant="ghost"
      className="-mr-4"
      title={label}
      aria-label={label}
      lang={nextLanguage}
      onClick={() => switchTo(nextLanguage)}
    >
      <svg
        aria-hidden="true"
        className="size-auto rounded-[3px]"
        width="24"
        height="16"
        viewBox="0 0 36 24"
      >
        {language === "en" ? (
          <>
            <path fill="#123577" d="M0 0h36v24H0z" />
            <path stroke="white" strokeWidth="5" d="M0 0l36 24M36 0L0 24" />
            <path stroke="#d81e38" strokeWidth="2" d="M0 0l36 24M36 0L0 24" />
            <path stroke="white" strokeWidth="9" d="M18 0v24M0 12h36" />
            <path stroke="#d81e38" strokeWidth="5" d="M18 0v24M0 12h36" />
          </>
        ) : (
          <>
            <path fill="white" d="M0 0h36v8H0z" />
            <path fill="#1355bb" d="M0 8h36v8H0z" />
            <path fill="#ef3543" d="M0 16h36v8H0z" />
          </>
        )}
      </svg>
    </Button>
  );
}
