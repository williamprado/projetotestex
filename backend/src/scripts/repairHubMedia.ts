import "../bootstrap";
import "../database";

import { runRepairHubMedia } from "../services/ChannelHubService/RepairHubMediaRunner";
import logger from "../utils/logger";

// Uso: npx ts-node src/scripts/repairHubMedia.ts [companyId]
const companyId = process.argv[2] ? Number(process.argv[2]) : undefined;

runRepairHubMedia(companyId)
  .then(resultado => {
    logger.info(
      `[repairHubMedia] concluído: ${JSON.stringify(resultado)}`
    );
    process.exit(0);
  })
  .catch(err => {
    logger.error("[repairHubMedia] falhou", err);
    process.exit(1);
  });
