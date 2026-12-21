jest.mock("../models/Ticket", () => ({ findOne: jest.fn() }));
jest.mock("../models/User", () => ({ findOne: jest.fn() }));
jest.mock("../models/Queue", () => ({}));
jest.mock("../services/ConversationAnalysisService/ConversationAnalysisService", () => ({
  analyzeConversation: jest.fn(),
  getLatestAnalysis: jest.fn()
}));

import Ticket from "../models/Ticket";
import User from "../models/User";
import { authorizeTicket } from "../controllers/ConversationAnalysisController";

const request = (overrides = {}) => ({
  user: { id: 7, companyId: 11, profile: "user", ...overrides }
} as any);

describe("conversation analysis resource authorization", () => {
  beforeEach(() => jest.clearAllMocks());

  it("does not reveal a ticket from another tenant", async () => {
    (Ticket.findOne as jest.Mock).mockResolvedValue(null);
    await expect(authorizeTicket(99, request())).rejects.toMatchObject({ statusCode: 404 });
    expect(Ticket.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 99, companyId: 11 } }));
  });

  it("allows the assigned attendant", async () => {
    (Ticket.findOne as jest.Mock).mockResolvedValue({ id: 99, userId: 7, queueId: 3 });
    await expect(authorizeTicket(99, request())).resolves.toBeUndefined();
    expect(User.findOne).not.toHaveBeenCalled();
  });

  it("allows queue members and rejects users outside the resource", async () => {
    (Ticket.findOne as jest.Mock).mockResolvedValue({ id: 99, userId: 8, queueId: 3 });
    (User.findOne as jest.Mock).mockResolvedValueOnce({ queues: [{ id: 3 }] }).mockResolvedValueOnce({ queues: [{ id: 4 }] });
    await expect(authorizeTicket(99, request())).resolves.toBeUndefined();
    await expect(authorizeTicket(99, request())).rejects.toMatchObject({ statusCode: 403 });
  });
});
