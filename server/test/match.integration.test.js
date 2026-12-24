import mongoose from 'mongoose';
import { createClient } from 'redis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createInningsState, DEMO_TEAMS } from '../src/cricket/demo-match.js';
import { createLogger } from '../src/config/logger.js';
import { Ball } from '../src/models/ball.model.js';
import { Innings } from '../src/models/innings.model.js';
import { MatchCycle } from '../src/models/match-cycle.model.js';
import { Match } from '../src/models/match.model.js';
import { OutboxEvent } from '../src/models/outbox-event.model.js';
import { Over } from '../src/models/over.model.js';
import { User } from '../src/models/user.model.js';
import { createMatchRepository } from '../src/repositories/match.repository.js';
import { createUserRepository } from '../src/repositories/user.repository.js';
import { createSimulationCoordinator } from '../src/simulator/coordinator.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createDeliveryService } from '../src/services/delivery.service.js';
import { createDemoMatchService } from '../src/services/demo-match.service.js';
import { createJwtService } from '../src/services/jwt.service.js';
import { createMatchService } from '../src/services/match.service.js';
import { createPasswordService } from '../src/services/password.service.js';

const mongoUri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://localhost:27017/krikbuzz_test?replicaSet=rs0';
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const logger = createLogger({ level: 'silent' });
const models = {
  MatchModel: Match,
  MatchCycleModel: MatchCycle,
  InningsModel: Innings,
  BallModel: Ball,
  OverModel: Over,
  OutboxEventModel: OutboxEvent,
};
let redisClient;
let userRepository;
let authService;
let jwtService;

function queueGenerator(deliveries) {
  let index = 0;
  return {
    next: () =>
      structuredClone(deliveries[Math.min(index++, deliveries.length - 1)]),
  };
}

function deliveryService(overrides = {}) {
  return createDeliveryService({ ...models, ...overrides });
}

function dependencies(
  deliveries = [{ batterRuns: 0 }],
  service = deliveryService(),
) {
  const matchRepository = createMatchRepository({
    MatchModel: Match,
    BallModel: Ball,
  });
  return {
    matchService: createMatchService({ matchRepository }),
    simulationCoordinator: createSimulationCoordinator({
      redisClient,
      MatchModel: Match,
      deliveryService: service,
      generator: queueGenerator(deliveries),
    }),
  };
}

function testApp(matchDependencies) {
  return createApp({
    config: { CLIENT_URL: 'http://localhost:5173', LOG_LEVEL: 'silent' },
    logger,
    readinessService: {
      check: async () => ({
        ready: true,
        dependencies: { mongodb: 'ok', redis: 'ok' },
      }),
    },
    authDependencies: { authService, jwtService, userRepository },
    matchDependencies,
  });
}

async function seedDemo() {
  return createDemoMatchService({
    MatchModel: Match,
    MatchCycleModel: MatchCycle,
    InningsModel: Innings,
  }).ensure();
}

async function createUser(role, email) {
  const passwordHash = await createPasswordService({ rounds: 4 }).hash(
    'StrongPassword123',
  );
  const user = await userRepository.create({
    name: `${role} user`,
    email,
    passwordHash,
    role,
  });
  const publicUser = authService.getPublicUser(user);
  return { user: publicUser, token: jwtService.sign(publicUser) };
}

beforeAll(async () => {
  if (!new URL(mongoUri).pathname.toLowerCase().includes('_test'))
    throw new Error(
      'Refusing to run match integration tests outside a _test database',
    );
  await mongoose.connect(mongoUri);
  redisClient = createClient({ url: redisUrl });
  await redisClient.connect();
  await Promise.all([
    Match.init(),
    MatchCycle.init(),
    Innings.init(),
    Ball.init(),
    Over.init(),
    OutboxEvent.init(),
    User.init(),
  ]);
  userRepository = createUserRepository(User);
  jwtService = createJwtService({
    secret: 'phase-three-test-secret-that-is-longer-than-32-characters',
    expiresIn: '1d',
  });
  authService = createAuthService({
    userRepository,
    passwordService: createPasswordService({ rounds: 4 }),
    jwtService,
  });
});

beforeEach(async () => {
  await Promise.all([
    Match.deleteMany({}),
    MatchCycle.deleteMany({}),
    Innings.deleteMany({}),
    Ball.deleteMany({}),
    Over.deleteMany({}),
    OutboxEvent.deleteMany({}),
    User.deleteMany({}),
  ]);
  await redisClient.del('simulator:turn:demo', 'simulator:leader:demo');
});

afterAll(async () => {
  await Promise.all([
    Match.deleteMany({}),
    MatchCycle.deleteMany({}),
    Innings.deleteMany({}),
    Ball.deleteMany({}),
    Over.deleteMany({}),
    OutboxEvent.deleteMany({}),
    User.deleteMany({}),
  ]);
  await redisClient.del('simulator:turn:demo', 'simulator:leader:demo');
  await redisClient.quit();
  await mongoose.disconnect();
});

describe('persistent delivery pipeline and match API', () => {
  it('seeds and returns the fictional public demo match', async () => {
    await seedDemo();
    const response = await request(testApp(dependencies())).get('/api/matches');
    expect(response.status).toBe(200);
    expect(response.body.matches[0]).toMatchObject({
      id: 'demo',
      simulated: true,
      cycleNumber: 1,
      lastSeq: 0,
    });
    expect(response.body.matches[0].teams).toHaveLength(2);
    expect(response.body.matches[0].teams[0].players).toHaveLength(11);
  });

  it('persists deliveries, outbox events, over state, and ordered replay', async () => {
    await seedDemo();
    const matchDependencies = dependencies([
      { batterRuns: 1 },
      { batterRuns: 0, extraType: 'wide', extraRuns: 1 },
      { batterRuns: 4 },
    ]);
    await matchDependencies.simulationCoordinator.runDelivery('demo');
    await matchDependencies.simulationCoordinator.runDelivery('demo');
    await matchDependencies.simulationCoordinator.runDelivery('demo');
    const response = await request(testApp(matchDependencies)).get(
      '/api/matches/demo/balls?since=1',
    );
    expect(response.status).toBe(200);
    expect(response.body.balls.map((ball) => ball.seq)).toEqual([2, 3]);
    expect(response.body.balls[0].isLegal).toBe(false);
    expect(await OutboxEvent.countDocuments({ type: 'ball.persisted' })).toBe(
      3,
    );
    const over = await Over.findOne({ number: 0 });
    expect(over).toMatchObject({
      deliveries: 3,
      legalBalls: 2,
      runs: 6,
      status: 'live',
    });
  });

  it('prevents concurrent delivery attempts and preserves a unique sequence', async () => {
    await seedDemo();
    const coordinator = dependencies([{ batterRuns: 1 }]).simulationCoordinator;
    const results = await Promise.allSettled([
      coordinator.runDelivery('demo'),
      coordinator.runDelivery('demo'),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(await Ball.countDocuments()).toBe(1);
    const match = await Match.findOne({ publicId: 'demo' });
    expect(match.lastCommittedSeq).toBe(1);
  });

  it('rolls back every transactional write when a later operation fails', async () => {
    const match = await seedDemo();
    const fenced = await Match.findByIdAndUpdate(
      match._id,
      { $inc: { simulatorFence: 1 } },
      { returnDocument: 'after' },
    );
    const failingService = deliveryService({
      hooks: {
        afterBallInserted: async () => {
          throw new Error('injected rollback');
        },
      },
    });
    await expect(
      failingService.commitDelivery({
        publicId: 'demo',
        delivery: { batterRuns: 4 },
        fence: fenced.simulatorFence,
      }),
    ).rejects.toThrow('injected rollback');
    expect(await Ball.countDocuments()).toBe(0);
    expect(await Over.countDocuments()).toBe(0);
    expect(await OutboxEvent.countDocuments()).toBe(0);
    expect((await Match.findById(match._id)).lastCommittedSeq).toBe(0);
  });

  it('resumes from persisted state after service reconstruction', async () => {
    await seedDemo();
    await dependencies([{ batterRuns: 1 }]).simulationCoordinator.runDelivery(
      'demo',
    );
    const reconstructed = dependencies([{ batterRuns: 2 }]);
    const second =
      await reconstructed.simulationCoordinator.runDelivery('demo');
    expect(second.seq).toBe(2);
    expect(second.score.runs).toBe(3);
  });

  it('starts a fresh cycle without resetting the match sequence', async () => {
    const match = await seedDemo();
    const firstCompleted = {
      ...createInningsState({
        inningsNumber: 1,
        battingTeam: DEMO_TEAMS[0],
        bowlingTeam: DEMO_TEAMS[1],
      }),
      status: 'completed',
      runs: 10,
      legalBalls: 6,
    };
    const chase = createInningsState({
      inningsNumber: 2,
      battingTeam: DEMO_TEAMS[1],
      bowlingTeam: DEMO_TEAMS[0],
      target: 11,
    });
    chase.runs = 10;
    await Match.updateOne(
      { _id: match._id },
      { $set: { firstInnings: firstCompleted, currentInnings: chase } },
    );
    await Innings.updateOne(
      { matchId: match._id, number: 1 },
      { $set: { state: firstCompleted } },
    );
    await Innings.create({
      matchId: match._id,
      cycleId: match.currentCycleId,
      cycleNumber: 1,
      number: 2,
      state: chase,
    });
    const coordinator = dependencies([
      { batterRuns: 1 },
      { batterRuns: 0 },
    ]).simulationCoordinator;
    const winningBall = await coordinator.runDelivery('demo');
    expect(winningBall.seq).toBe(1);
    const afterLoop = await Match.findById(match._id);
    expect(afterLoop.currentCycleNumber).toBe(2);
    expect(afterLoop.currentInnings).toMatchObject({
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      inningsNumber: 1,
    });
    const nextBall = await coordinator.runDelivery('demo');
    expect(nextBall.seq).toBe(2);
    expect(nextBall.cycleNumber).toBe(2);
    expect(await Ball.countDocuments()).toBe(2);
  });

  it('keeps reads public and restricts manual simulation to administrators', async () => {
    await seedDemo();
    const matchDependencies = dependencies([{ batterRuns: 0 }]);
    const app = testApp(matchDependencies);
    const fan = await createUser('fan', 'fan-match@example.com');
    const admin = await createUser('admin', 'admin-match@example.com');
    expect((await request(app).get('/api/matches')).status).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/simulate')
          .send({ operation: 'delivery' })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/simulate')
          .set('authorization', `Bearer ${fan.token}`)
          .send({ operation: 'delivery' })
      ).status,
    ).toBe(403);
    const simulated = await request(app)
      .post('/api/matches/demo/simulate')
      .set('authorization', `Bearer ${admin.token}`)
      .send({ operation: 'delivery' });
    expect(simulated.status).toBe(201);
    expect(simulated.body.ball.seq).toBe(1);
  });
});
