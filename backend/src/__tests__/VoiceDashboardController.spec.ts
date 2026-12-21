jest.mock("../database", () => ({ __esModule: true, default: { query: jest.fn() } }));
import sequelize from "../database";
import { index } from "../controllers/VoiceDashboardController";

const response = () => { const res: any = {}; res.status = jest.fn(() => res); res.json = jest.fn(value => value); return res; };
describe("VoiceDashboardController", () => {
  it("keeps null latency unavailable and scopes every aggregate filter", async () => {
    const query = sequelize.query as jest.Mock;
    query.mockResolvedValueOnce([{ total: 1, inbound: 0, outbound: 1, answered: 1, unanswered: 0, busy: 0, failed: 0, durationTotalSeconds: 8, durationAverageSeconds: 8, aiCalls: 1, handoffs: 0, completedAi: 1 }]);
    query.mockResolvedValueOnce([]);
    query.mockResolvedValueOnce([{ stt: null, llmTts: null, firstAudio: null, turn: null, sttP95: null, llmTtsP95: null, firstAudioP95: null, turnP95: null, samples: 1, fallbackSamples: 0, fallbacks: 0 }]);
    query.mockResolvedValueOnce([{ provider: "piper", samples: 1, firstAudioAverage: null, firstAudioP95: null, turnAverage: null, turnP95: null, fallbacks: 0 }]);
    query.mockResolvedValueOnce([{ total: 0 }]);
    const req: any = { user: { companyId: 7 }, query: { startDate: "2026-01-01", endDate: "2026-01-02", agentId: "8", campaignId: "9", provider: "piper" } };
    const res = response(); await index(req, res);
    const payload = res.json.mock.calls[0][0];
    expect(payload.latencyMs.stt).toBeNull(); expect(payload.latencyMs.firstAudioP95).toBeNull(); expect(payload.latencyMs.fallbackRate).toBeNull();
    expect(payload.providerLatency).toEqual([expect.objectContaining({ provider: "piper", samples: 1 })]);
    expect(query).toHaveBeenCalledTimes(5);
    for (const call of query.mock.calls) expect(call[1].replacements).toEqual(expect.objectContaining({ companyId: 7, agentId: 8, campaignId: 9, provider: "piper" }));
    expect(query.mock.calls[2][0]).toContain('m."voiceAgentId"=:agentId');
    expect(query.mock.calls[3][0]).toContain('m."companyId"=:companyId');
    expect(query.mock.calls[4][0]).toContain('a.voice_agent_id=:agentId');
    expect(query.mock.calls[2][0]).toContain('PERCENTILE_CONT(0.95)');
  });
});
