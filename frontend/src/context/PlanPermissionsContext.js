import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { AuthContext } from "./Auth/AuthContext";
import usePlans from "../hooks/usePlans";
import useSubscriptionRefresh from "../hooks/useSubscriptionRefresh";
import { subscriptionAccessActive } from "./subscriptionPermissionsState";
import { createSubscriptionLoader } from "../utils/subscriptionLoader";

const defaultState = {
  loading: true,
  planActive: false,
  campaigns: false,
  openAi: false,
  aiEnabled: false,
  aiAgent: false,
  aiDailyCredits: 0,
  kanban: false,
  internalChat: false,
  schedules: false,
  integrations: false,
  externalApi: false,
  notifica_mehub: false,
  whatsapp_whatsmeow: false,
  whatsapp_whaleys: false,
  email: false,
  gestor_financas: false,
  gestor_financeiro_ia: false,
  meetings: false,
  firecrawl: false,
  propostas: false,
  followUps: false,
  webphone: false,
  wacalls: false,
  copiloto: false,
  agentComputer: false,
};

const PlanPermissionsContext = createContext({
  ...defaultState,
  canAccess: () => false,
});

export const PlanPermissionsProvider = ({ children }) => {
  const { user } = useContext(AuthContext);
  const { getPlanCompany } = usePlans();

  const [state, setState] = useState(() => ({
    ...defaultState, companyId: user?.companyId,
    planActive: user?.super === true || user?.profile === "super"
  }));
  const fetchPlan = useRef(getPlanCompany);
  fetchPlan.current = getPlanCompany;
  const loaderRef = useRef(null);
  const refresh = useCallback(() => loaderRef.current?.refresh(), []);
  useSubscriptionRefresh({ companyId: user?.companyId, onRefresh: refresh });

  useEffect(() => {
    const isSuper = user?.super === true || user?.profile === "super";
    setState({ ...defaultState, companyId: user?.companyId, loading: Boolean(user?.companyId), planActive: isSuper });
    if (!user?.companyId) return undefined;
    const loader = createSubscriptionLoader(
      () => fetchPlan.current(undefined, user.companyId),
      planConfigs => {
        if (Number(planConfigs?.id) !== Number(user.companyId)) {
          setState({ ...defaultState, companyId: user.companyId, loading: false, planActive: isSuper });
          return;
        }
        const plan = planConfigs?.plan || {};
        if (planConfigs?.plan) {
          const planActive = subscriptionAccessActive(planConfigs, { super: user?.super, profile: user?.profile });
          
          const aiEnabled = typeof plan.aiEnabled === "boolean" ? Boolean(plan.aiEnabled) : Boolean(plan.useOpenAi);
          const aiAgent = typeof plan.aiAgentEnabled === "boolean" ? Boolean(plan.aiAgentEnabled) : aiEnabled;
          setState({
            companyId: user.companyId,
            loading: false,
            planActive,
            campaigns: Boolean(plan.useCampaigns),
            openAi: aiEnabled,
            aiEnabled,
            aiAgent,
            aiDailyCredits: Number(plan.aiDailyCredits ?? plan.aiCredits ?? 0),
            kanban: Boolean(plan.useKanban),
            internalChat: Boolean(plan.useInternalChat),
            schedules: Boolean(plan.useSchedules),
            integrations: Boolean(plan.useIntegrations),
            externalApi: Boolean(plan.useExternalApi),
            notifica_mehub: Boolean(plan.notifica_mehub),
            whatsapp_whatsmeow: false, // Suspenso durante a nova arquitetura.
            whatsapp_whaleys: Boolean(plan.whatsapp_whaleys),
            email: Boolean(plan.email),
            gestor_financas: Boolean(plan.gestor_financas),
            gestor_financeiro_ia: Boolean(plan.gestor_financeiro_ia),
            meetings: Boolean(plan.useMeetings),
            firecrawl: Boolean(plan.useFirecrawl),
            propostas: Boolean(plan.usePropostas),
            followUps: Boolean(plan.useFollowUps),
            webphone: Boolean(plan.useWebphone),
            wacalls: Boolean(plan.useWhatsmeowVoip),
            copiloto: Boolean(plan.useCopiloto),
            agentComputer: Boolean(plan.useAgentComputer),
          });
        } else {
          setState({ ...defaultState, companyId: user.companyId, loading: false, planActive: isSuper });
        }
      },
      // Keep an already fetched DTO during a transient network failure. Initial
      // failure stays closed; reconnection/focus can recover without a reload.
      () => setState(previous => ({ ...previous, loading: false }))
    );
    loaderRef.current = loader;
    loader.refresh();
    return () => {
      loader.dispose();
      if (loaderRef.current === loader) loaderRef.current = null;
    };
  }, [user?.companyId, user?.super, user?.profile]);

  const value = useMemo(() => {
    const current = Number(state.companyId) === Number(user?.companyId) ? state : {
      ...defaultState, loading: Boolean(user?.companyId),
      planActive: user?.super === true || user?.profile === "super"
    };
    const canAccess = (featureKey) => {
      if (!featureKey) return true;
      return Boolean(current[featureKey]);
    };

    return { ...current, canAccess };
  }, [state, user?.companyId, user?.super, user?.profile]);

  return (
    <PlanPermissionsContext.Provider value={value}>
      {children}
    </PlanPermissionsContext.Provider>
  );
};

export const usePlanPermissions = () => {
  return useContext(PlanPermissionsContext);
};

export default PlanPermissionsContext;
