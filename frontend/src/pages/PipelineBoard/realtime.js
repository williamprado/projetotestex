export const realtimeOpportunity = (payload) => {
  const opportunity = payload?.opportunity;
  if (!opportunity) return null;

  return {
    ...opportunity,
    lead: payload.lead || opportunity.lead || null,
    pipelineId: opportunity.pipelineId || payload.pipelineId,
    stageId: opportunity.stageId || payload.stageId,
    leadId: opportunity.leadId || payload.lead?.id || null,
    contact: opportunity.contact || null,
    prediction: opportunity.prediction
      ? {
          probability: opportunity.prediction.predictedCloseProbability,
          riskLevel: opportunity.prediction.riskLevel,
          explanation: opportunity.prediction.explanation,
        }
      : undefined,
  };
};

export const matchesRealtimeFilters = (opportunity, context) => {
  if (!opportunity) return false;
  const lead = opportunity.lead || {};
  const search = String(context.searchText || "").toLowerCase().trim();
  if (search) {
    const searchable = [
      opportunity.title,
      lead.name,
      opportunity.contact?.name,
      lead.companyName,
      lead.cnpj,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (!searchable.includes(search)) return false;
  }

  if (context.viewMode === "personal" && Number(lead.ownerUserId) !== Number(context.userId)) {
    return false;
  }
  if (context.ownerUserId && Number(lead.ownerUserId) !== Number(context.ownerUserId)) {
    return false;
  }
  if (context.riskFilter && opportunity.prediction?.riskLevel !== context.riskFilter) {
    return false;
  }
  if (context.onlyAI && !opportunity.prediction) return false;
  if (context.onlyExpired && opportunity.slaStatus !== "EXPIRED") return false;
  return true;
};

export const applyRealtimeBoardEvent = (currentBoard, payload, context) => {
  const event = payload?.event;
  const opportunity = realtimeOpportunity(payload);
  const pipelineId = Number(payload?.pipelineId || opportunity?.pipelineId);
  if (!event || !opportunity || pipelineId !== Number(context.pipelineId)) {
    return { board: currentBoard, changed: false };
  }

  const leadId = Number(opportunity.leadId || payload?.lead?.id);
  const shouldDisplay = matchesRealtimeFilters(opportunity, context);
  let changed = false;

  const stages = (currentBoard.stages || []).map((stage) => {
    const existingIndex = (stage.opportunities || []).findIndex(
      (item) => Number(item.id) === Number(opportunity.id) ||
        (leadId && Number(item.leadId) === leadId),
    );
    const isTargetStage = Number(stage.id) === Number(opportunity.stageId);
    const isDelete = event === "lead.deleted";

    if (existingIndex >= 0 && (isDelete || !isTargetStage || !shouldDisplay)) {
      const next = [...stage.opportunities];
      next.splice(existingIndex, 1);
      changed = true;
      return {
        ...stage,
        opportunities: next,
        opportunitiesCount: Math.max(Number(stage.opportunitiesCount || 0) - 1, 0),
        totalValue: Math.max(Number(stage.totalValue || 0) - Number(opportunity.value || 0), 0),
        visibleOpportunitiesCount: next.length,
      };
    }

    if (!isTargetStage || !shouldDisplay || isDelete) return stage;

    const next = [...(stage.opportunities || [])];
    if (existingIndex >= 0) {
      next[existingIndex] = { ...next[existingIndex], ...opportunity };
      changed = true;
      return { ...stage, opportunities: next, visibleOpportunitiesCount: next.length };
    }

    next.unshift(opportunity);
    changed = true;
    return {
      ...stage,
      opportunities: next,
      opportunitiesCount: Number(stage.opportunitiesCount || 0) + 1,
      totalValue: Number(stage.totalValue || 0) + Number(opportunity.value || 0),
      visibleOpportunitiesCount: next.length,
    };
  });

  return { board: changed ? { ...currentBoard, stages } : currentBoard, changed };
};
