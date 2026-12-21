import CallSequence from "../../models/CallSequence";
import CallSequenceTarget from "../../models/CallSequenceTarget";
import MoveOpportunityService from "../OpportunityServices/MoveOpportunityService";

// Fecha o alvo de uma sequência de chamadas depois que uma ligação conduzida
// pelo agente de voz IA (wacalls outbound) termina. Replicado da lógica de
// CallSequenceController.updateTarget: mesmos estados, mesmos limites de
// tentativa e mesma movimentação de estágio no fim das tentativas.

const recalculateSequence = async (sequenceId: number): Promise<void> => {
  const targets = await CallSequenceTarget.findAll({
    where: { sequenceId },
    attributes: ["id", "status"]
  });

  const totalTargets = targets.length;
  const completedTargets = targets.filter(target =>
    ["ANSWERED", "NO_ANSWER", "FAILED", "CANCELLED", "SKIPPED"].includes(target.status)
  ).length;
  const answeredTargets = targets.filter(target => target.status === "ANSWERED").length;
  const failedTargets = targets.filter(target => ["FAILED", "NO_ANSWER"].includes(target.status)).length;

  const nextStatus =
    totalTargets > 0 && completedTargets === totalTargets
      ? "COMPLETED"
      : undefined;

  await CallSequence.update(
    {
      totalTargets,
      completedTargets,
      answeredTargets,
      failedTargets,
      ...(nextStatus ? { status: nextStatus, completedAt: new Date() } : {})
    },
    { where: { id: sequenceId } }
  );
};

interface FinishOptions {
  companyId: number;
  sequenceId: number;
  sequenceTargetId: number;
  /** Outcome bruto da chamada: answered | no_answer | busy | missed | failed */
  outcome: string;
  callRecordId?: number | null;
  callStatus?: string | null;
  metadata?: Record<string, unknown>;
}

export const finishWacallsSequenceTarget = async (options: FinishOptions): Promise<void> => {
  const sequence = await CallSequence.findOne({
    where: { id: options.sequenceId, companyId: options.companyId }
  });
  if (!sequence) return;

  const target = await CallSequenceTarget.findOne({
    where: { id: options.sequenceTargetId, sequenceId: sequence.id }
  });
  if (!target || ["ANSWERED", "NO_ANSWER", "FAILED", "SKIPPED", "CANCELLED"].includes(target.status)) {
    // Alvo já fechado (inclusive terminais por limite de tentativa): nunca
    // reabre nem conta tentativa dupla em /end repetido.
    return;
  }

  const status = options.outcome;
  const attempts = (target.attempts || 0) + 1;
  let nextStatus = target.status;
  let completedAt: Date | null = null;
  let nextMetadata: Record<string, unknown> = {
    ...(target.metadata || {}),
    ...(options.metadata || {})
  };

  if (status === "answered") {
    nextStatus = "ANSWERED";
    completedAt = new Date();
  } else if (status === "failed") {
    nextStatus = attempts >= sequence.maxAttempts ? "FAILED" : "PENDING";
    if (attempts >= sequence.maxAttempts) {
      completedAt = new Date();
    }
  } else if (["busy", "no_answer", "missed"].includes(status)) {
    const reachedLimit = attempts >= sequence.maxAttempts;
    nextStatus = reachedLimit ? "NO_ANSWER" : "PENDING";

    if (reachedLimit) {
      completedAt = new Date();

      if (sequence.onMaxAttempts === "move_stage" && sequence.nextStageId && target.opportunityId) {
        try {
          await MoveOpportunityService({
            opportunityId: target.opportunityId,
            toStageId: sequence.nextStageId,
            companyId: sequence.companyId,
            movedBy: "AUTOMATION",
            reason: "Call sequence max attempts reached"
          });

          nextMetadata = {
            ...nextMetadata,
            movedToStageId: sequence.nextStageId
          };
        } catch (error) {
          nextMetadata = {
            ...nextMetadata,
            moveError: (error as Error).message
          };
        }
      }
    }
  }

  await target.update({
    attempts,
    status: nextStatus,
    lastCallRecordId: options.callRecordId || target.lastCallRecordId,
    lastCallStatus: options.callStatus || status || target.lastCallStatus,
    lastOutcomeAt: new Date(),
    completedAt,
    metadata: nextMetadata
  });

  await recalculateSequence(sequence.id);
};

export default finishWacallsSequenceTarget;
