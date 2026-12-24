import { connectMongo, disconnectMongo } from '../src/config/database.js';
import { readEnvironment } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { Innings } from '../src/models/innings.model.js';
import { MatchCycle } from '../src/models/match-cycle.model.js';
import { Match } from '../src/models/match.model.js';
import { createDemoMatchService } from '../src/services/demo-match.service.js';

const config = readEnvironment();
const logger = createLogger({ level: config.LOG_LEVEL });
try {
  await connectMongo(config.MONGODB_URI, logger);
  await Promise.all([Match.init(), MatchCycle.init(), Innings.init()]);
  const service = createDemoMatchService({
    MatchModel: Match,
    MatchCycleModel: MatchCycle,
    InningsModel: Innings,
  });
  const match = await service.ensure();
  logger.info(
    { matchId: match.publicId, cycleNumber: match.currentCycleNumber },
    'Fictional demo match is ready',
  );
} catch (error) {
  logger.error({ err: error }, 'Demo match seed failed');
  process.exitCode = 1;
} finally {
  await disconnectMongo();
}
