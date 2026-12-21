// This is a conservative guard for common explicit claims, not a semantic proof.
// Unrecognized paraphrases can still make unverified claims.
export const UNVERIFIED_VOICE_RESPONSE = "Não consigo confirmar essa ação. Nossa equipe poderá verificar para você.";

const completedAction = /\b(?:agendei|agendamos|marquei|marcamos|reagendei|cancelei|cancelamos|transferi|transferimos|encaminhei|encaminhamos|atualizei|atualizamos|registrei|registramos|criei|criamos|reservei|reservamos|confirmei|confirmamos|agendad[oa]s?|marcad[oa]s?|reagendad[oa]s?|cancelad[oa]s?|transferid[oa]s?|encaminhad[oa]s?|atualizad[oa]s?|registrad[oa]s?|criad[oa]s?|reservad[oa]s?|confirmad[oa]s?)\b/g;

export const hasUnverifiedVoiceClaim = (text: string): boolean => {
  const normalized = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Separate conjunctions so a denial cannot exempt a later affirmative claim.
  const clauses = normalized.split(/[.!?;\n]+|\b(?:mas|porem|contudo)\b/);
  for (const clause of clauses) {
    completedAction.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = completedAction.exec(clause)) !== null) {
      const before = clause.slice(Math.max(0, match.index - 35), match.index);
      // Preserve common direct negations, without exempting a separate statement.
      if (!/\b(?:nao|nunca|jamais)\s+(?:(?:foi|esta|fiz|tenho|havia|houve|tinha|sera|tinhamos|esta sendo)\s+){0,2}$/.test(before)) return true;
    }
  }
  return false;
};
