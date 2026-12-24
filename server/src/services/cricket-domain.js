import { Ball } from '../models/ball.model.js';
import { Innings } from '../models/innings.model.js';
import { MatchCycle } from '../models/match-cycle.model.js';
import { Match } from '../models/match.model.js';
import { OutboxEvent } from '../models/outbox-event.model.js';
import { Over } from '../models/over.model.js';
import { createMatchRepository } from '../repositories/match.repository.js';
import { createDeliveryGenerator } from '../simulator/delivery-generator.js';
import { createSimulationCoordinator } from '../simulator/coordinator.js';
import { createDeliveryService } from './delivery.service.js';
import { createDemoMatchService } from './demo-match.service.js';
import { createMatchService } from './match.service.js';

export async function createCricketDomain({ redisClient, simulatorSeed }) {
  await Promise.all([
    Match.init(),
    MatchCycle.init(),
    Innings.init(),
    Ball.init(),
    Over.init(),
    OutboxEvent.init(),
  ]);
  const demoMatchService = createDemoMatchService({
    MatchModel: Match,
    MatchCycleModel: MatchCycle,
    InningsModel: Innings,
  });
  await demoMatchService.ensure();
  const matchRepository = createMatchRepository({
    MatchModel: Match,
    BallModel: Ball,
  });
  const deliveryService = createDeliveryService({
    MatchModel: Match,
    MatchCycleModel: MatchCycle,
    InningsModel: Innings,
    BallModel: Ball,
    OverModel: Over,
    OutboxEventModel: OutboxEvent,
  });
  const simulationCoordinator = createSimulationCoordinator({
    redisClient,
    MatchModel: Match,
    deliveryService,
    generator: createDeliveryGenerator({ seed: simulatorSeed }),
  });
  return {
    demoMatchService,
    deliveryService,
    matchService: createMatchService({ matchRepository }),
    simulationCoordinator,
  };
}
