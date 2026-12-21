import { useContext, useEffect, useState } from "react";
import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { DEFAULT_TIMEZONE, TIMEZONE_SETTING_KEY, isValidTimezone } from "../utils/timezones";

// Fuso horário da empresa (Sistema > Configurações > Fuso horário) para
// qualquer tela ou módulo do sistema. Lê o cache local primeiro (sem
// "pulo" visual) e confirma com a API. Quem salva o fuso deve chamar
// writeCompanyTimezoneCache para as demais telas verem o valor na hora.

const cacheKey = (companyId) => `company-timezone:${companyId}`;

export const readCompanyTimezoneCache = (companyId) => {
  if (!companyId) return null;
  try {
    const value = localStorage.getItem(cacheKey(companyId));
    return isValidTimezone(value) ? value : null;
  } catch (err) {
    return null;
  }
};

export const writeCompanyTimezoneCache = (companyId, timezone) => {
  if (!companyId) return;
  try {
    if (isValidTimezone(timezone)) {
      localStorage.setItem(cacheKey(companyId), timezone);
    } else {
      localStorage.removeItem(cacheKey(companyId));
    }
  } catch (err) {
    // localStorage indisponível: segue só em memória
  }
};

export const fetchCompanyTimezone = async () => {
  const { data } = await api.get(`/settings/${TIMEZONE_SETTING_KEY}`);
  const value = data?.value;
  return isValidTimezone(value) ? value : DEFAULT_TIMEZONE;
};

const useCompanyTimezone = () => {
  const { user } = useContext(AuthContext);
  const companyId = user?.companyId;
  const [timezone, setTimezone] = useState(() => readCompanyTimezoneCache(companyId) || DEFAULT_TIMEZONE);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!companyId) return undefined;
    let cancelled = false;
    setTimezone(readCompanyTimezoneCache(companyId) || DEFAULT_TIMEZONE);
    fetchCompanyTimezone()
      .then((value) => {
        if (cancelled) return;
        setTimezone(value);
        writeCompanyTimezoneCache(companyId, value);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  return { timezone, loading };
};

export default useCompanyTimezone;
