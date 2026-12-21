import { applyRealtimeBoardEvent } from "./realtime";

const board = () => ({
  stages: [
    { id: 1, opportunitiesCount: 0, totalValue: 0, opportunities: [] },
    { id: 2, opportunitiesCount: 1, totalValue: 10, opportunities: [
      { id: 9, leadId: 90, stageId: 2, value: 10 }
    ] }
  ]
});

const payload = (overrides = {}) => ({
  event: "lead.created",
  pipelineId: 7,
  stageId: 1,
  lead: { id: 11, name: "João", ownerUserId: 3 },
  opportunity: { id: 12, leadId: 11, pipelineId: 7, stageId: 1, value: 20 },
  ...overrides
});

const context = { pipelineId: 7, userId: 3, viewMode: "team" };

test("insere um lead novo e trata o mesmo evento como idempotente", () => {
  const first = applyRealtimeBoardEvent(board(), payload(), context);
  const second = applyRealtimeBoardEvent(first.board, payload(), context);

  expect(first.board.stages[0].opportunities).toHaveLength(1);
  expect(second.board.stages[0].opportunities).toHaveLength(1);
});

test("ignora outro funil e move o card entre etapas", () => {
  const ignored = applyRealtimeBoardEvent(board(), payload({ pipelineId: 99 }), context);
  expect(ignored.changed).toBe(false);

  const moved = applyRealtimeBoardEvent(board(), payload({
    event: "lead.moved",
    stageId: 1,
    opportunity: { id: 9, leadId: 90, pipelineId: 7, stageId: 1, value: 10 },
    lead: { id: 90, name: "Existente", ownerUserId: 3 }
  }), context);

  expect(moved.board.stages[1].opportunities).toHaveLength(0);
  expect(moved.board.stages[0].opportunities[0].id).toBe(9);
});
