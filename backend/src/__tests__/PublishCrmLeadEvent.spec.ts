const mockLeadFindOne = jest.fn();
const mockOpportunityFindOne = jest.fn();
const mockEmit = jest.fn();

jest.mock("../models/CrmLead", () => ({
  __esModule: true,
  default: { findOne: mockLeadFindOne }
}));
jest.mock("../models/Opportunity", () => ({
  __esModule: true,
  default: { findOne: mockOpportunityFindOne }
}));
jest.mock("../models/Contact", () => ({ __esModule: true, default: {} }));
jest.mock("../models/OpportunityPrediction", () => ({ __esModule: true, default: {} }));
jest.mock("../libs/socket", () => ({
  getIO: () => ({ to: () => ({ emit: mockEmit }) })
}));
jest.mock("../utils/logger", () => ({ warn: jest.fn() }));

import PublishCrmLeadEventService from "../services/PipelineServices/PublishCrmLeadEventService";

describe("PublishCrmLeadEventService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLeadFindOne.mockResolvedValue({
      id: 11,
      companyId: 7,
      pipelineId: 20,
      stageId: 2,
      name: "Lead isolado",
      toJSON: () => ({ id: 11, companyId: 7, pipelineId: 20, stageId: 2, name: "Lead isolado" })
    });
    mockOpportunityFindOne.mockResolvedValue({
      id: 91,
      companyId: 7,
      pipelineId: 20,
      stageId: 2,
      leadId: 11,
      toJSON: () => ({ id: 91, companyId: 7, pipelineId: 20, stageId: 2, leadId: 11 })
    });
  });

  it("publica somente na sala da empresa e inclui contexto do funil", async () => {
    await PublishCrmLeadEventService({
      event: "lead.created",
      companyId: 7,
      leadId: 11
    });

    expect(mockOpportunityFindOne).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ companyId: 7 })
    }));
    expect(mockEmit).toHaveBeenCalledWith("company-7-crmLead", expect.objectContaining({
      event: "lead.created",
      tenantId: "7",
      pipelineId: 20,
      stageId: 2,
      lead: expect.objectContaining({ id: 11 })
    }));
  });
});
