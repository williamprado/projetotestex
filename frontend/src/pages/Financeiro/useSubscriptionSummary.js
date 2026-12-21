import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../services/api";
import { createSubscriptionLoader } from "../../utils/subscriptionLoader";
import useSubscriptionRefresh from "../../hooks/useSubscriptionRefresh";

const initial = companyId => ({ companyId, summary: null, loading: Boolean(companyId), refreshing: false, error: null });

export default function useSubscriptionSummary({ companyId }) {
  const [state, setState] = useState(() => initial(companyId));
  const scope = useRef(null);
  const refresh = useCallback(() => scope.current?.loader.refresh(), []);

  useEffect(() => {
    const context = { loader: null };
    setState(initial(companyId));
    if (!companyId) { scope.current = null; return undefined; }
    context.loader = createSubscriptionLoader(
      async () => {
        setState(previous => ({ ...previous, loading: !previous.summary, refreshing: true }));
        const { data } = await api.get("/saas-billing/summary");
        if (Number(data?.company?.id) !== Number(companyId)) throw new Error("Assinatura de outra empresa não pode ser exibida.");
        return data;
      },
      summary => setState(previous => ({ ...previous, summary, loading: false, refreshing: false, error: null })),
      error => setState(previous => ({ ...previous, loading: false, refreshing: false, error }))
    );
    scope.current = context;
    context.loader.refresh();
    return () => {
      context.loader.dispose();
      if (scope.current === context) scope.current = null;
    };
  }, [companyId]);

  useSubscriptionRefresh({ companyId, onRefresh: refresh });

  return { ...(Number(state.companyId) === Number(companyId) ? state : initial(companyId)), refresh };
}
