import { useEffect, useState } from "react";
import {
  TIMEZONE_EVENT,
  currentMonthKey,
  currentMonthLabel,
  getTimezone,
  todayInTz,
} from "@/lib/timezone";

// Fuso horário atual do usuário (localStorage, espelho do perfil) com
// re-render quando a página Configurações altera o valor.
export const useTimezone = () => {
  const [timezone, setTz] = useState<string>(getTimezone());

  useEffect(() => {
    const handler = () => setTz(getTimezone());
    window.addEventListener(TIMEZONE_EVENT, handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(TIMEZONE_EVENT, handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  return {
    timezone,
    today: todayInTz(timezone),
    monthKey: currentMonthKey(timezone),
    monthLabel: currentMonthLabel(timezone),
  };
};

export default useTimezone;
