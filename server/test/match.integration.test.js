import mongoose from 'mongoose';
import { createServer } from 'node:http';
import { once } from 'node:events';
import WebSocket from 'ws';
import { Prediction } from '../src/models/prediction.model.js';
import {
  predictionPoints,
  settleOver,
} from '../src/services/prediction.service.js';
import { attachHub } from '../src/websocket/hub.js';
import { startDispatcher } from '../src/websocket/outbox.js';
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
    Prediction.init(),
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
    Prediction.deleteMany({}),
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
    Prediction.deleteMany({}),
  ]);
  await redisClient.del('simulator:turn:demo', 'simulator:leader:demo');
  await redisClient.quit();
  await mongoose.disconnect();
});

describe('persistent delivery pipeline and match API', () => {
  it('validates submissions and arbitrates concurrent duplicates', async () => {
    await seedDemo();
    const app = testApp(dependencies());
    const fan = await createUser('fan', 'predict@example.test');
    const endpoint = '/api/matches/demo/predictions';
    const payload = { innings: 1, over: 1, bucket: '6-10' };
    const submit = (body) =>
      request(app)
        .post(endpoint)
        .set('authorization', `Bearer ${fan.token}`)
        .send(body);
    expect((await request(app).post(endpoint).send(payload)).status).toBe(401);
    expect((await submit({ ...payload, bucket: 'bad' })).status).toBe(400);
    expect((await submit({ ...payload, userId: fan.user.id })).status).toBe(
      400,
    );
    const responses = await Promise.all([submit(payload), submit(payload)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await submit(payload)).status).toBe(409);
    const history = await request(app)
      .get(`${endpoint}/me`)
      .set('authorization', `Bearer ${fan.token}`);
    expect(history.body.predictions).toHaveLength(1);
  });

  it('serializes prediction acceptance against a concurrent illegal opening delivery', async () => {
    const match = await seedDemo();
    const fan = await createUser('fan', 'race@example.test');
    const deps = dependencies([{ extraType: 'wide', extraRuns: 1 }]);
    const app = testApp(deps);
    const submit = () =>
      request(app)
        .post('/api/matches/demo/predictions')
        .set('authorization', `Bearer ${fan.token}`)
        .send({ innings: 1, over: 1, bucket: '0-5' });
    const [ball, response] = await Promise.all([
      deps.simulationCoordinator.runDelivery('demo'),
      submit(),
    ]);
    expect(ball.isLegal).toBe(false);
    expect([201, 409]).toContain(response.status);
    expect(await Prediction.countDocuments({ matchId: match._id })).toBe(
      response.status === 201 ? 1 : 0,
    );
    expect((await submit()).status).toBe(409);
    expect((await Match.findById(match._id)).currentInnings.legalBalls).toBe(0);
  });

  it('settles all nine scoring combinations', () => {
    const values = ['0-5', '6-10', '11+'];
    expect(
      values.map((actual) =>
        values.map((predicted) => predictionPoints(predicted, actual)),
      ),
    ).toEqual([
      [10, 3, 0],
      [3, 10, 3],
      [0, 3, 10],
    ]);
  });

  it('settles extras once and broadcasts a cycle-scoped leaderboard refresh', async () => {
    const match = await seedDemo();
    const fan = await createUser('fan', 'leader@example.test');
    const deps = dependencies([
      { extraType: 'wide', extraRuns: 2 },
      { batterRuns: 1 },
    ]);
    const app = testApp(deps);
    const subscriber = redisClient.duplicate();
    const publisher = redisClient.duplicate();
    await Promise.all([subscriber.connect(), publisher.connect()]);
    const server = createServer(app);
    const closeHub = await attachHub({
      server,
      subscriber,
      Match,
      Ball,
      origin: 'http://localhost:5173',
      logger,
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const socket = new WebSocket(
      `ws://127.0.0.1:${server.address().port}/ws?matchId=demo&since=0`,
    );
    const events = [];
    socket.on('message', (data) => events.push(JSON.parse(data)));
    let stopDispatch;
    try {
      await expect
        .poll(() => events.some(({ type }) => type === 'replay_complete'))
        .toBe(true);
      expect(
        (
          await request(app)
            .post('/api/matches/demo/predictions')
            .set('authorization', `Bearer ${fan.token}`)
            .send({ innings: 1, over: 1, bucket: '6-10' })
        ).status,
      ).toBe(201);
      for (let i = 0; i < 7; i += 1)
        await deps.simulationCoordinator.runDelivery('demo');
      const over = await Over.findOne({ matchId: match._id, number: 0 });
      expect(over.runs).toBe(8);
      const settlements = await Promise.all([
        settleOver(over.id),
        settleOver(over.id),
      ]);
      expect(settlements.filter(Boolean)).toHaveLength(1);
      stopDispatch = startDispatcher({
        Outbox: OutboxEvent,
        publisher,
        logger,
      });
      await expect
        .poll(() => events.some(({ type }) => type === 'leaderboard'))
        .toBe(true);
      const response = await request(app).get('/api/matches/demo/leaderboard');
      expect(response.body.entries).toEqual([
        {
          rank: 1,
          userId: fan.user.id,
          name: fan.user.name,
          points: 10,
          predictionsCount: 1,
          correctPredictions: 1,
        },
      ]);
      expect(events.find(({ type }) => type === 'leaderboard')).toMatchObject({
        cycleId: String(match.currentCycleId),
      });
      expect(
        events.find(({ type }) => type === 'leaderboard'),
      ).not.toHaveProperty('seq');
    } finally {
      closeHub();
      await stopDispatch?.();
      await new Promise((resolve) => server.close(resolve));
      await Promise.all([subscriber.quit(), publisher.quit()]);
    }
  });

  it('voids incomplete and unstarted overs and resets eligibility for a new cycle', async () => {
    const match = await seedDemo();
    const fan = await createUser('fan', 'void@example.test');
    const first = { ...match.currentInnings, status: 'completed', runs: 1 };
    const chase = createInningsState({
      inningsNumber: 2,
      battingTeam: DEMO_TEAMS[1],
      bowlingTeam: DEMO_TEAMS[0],
      target: 2,
    });
    await Match.updateOne(
      { _id: match._id },
      { $set: { firstInnings: first, currentInnings: chase } },
    );
    await Innings.create({
      matchId: match._id,
      cycleId: match.currentCycleId,
      cycleNumber: 1,
      number: 2,
      state: chase,
    });
    const deps = dependencies([{ batterRuns: 1 }]);
    const app = testApp(deps);
    const submit = (body) =>
      request(app)
        .post('/api/matches/demo/predictions')
        .set('authorization', `Bearer ${fan.token}`)
        .send(body);
    expect((await submit({ innings: 2, over: 1, bucket: '0-5' })).status).toBe(
      201,
    );
    await deps.simulationCoordinator.runDelivery('demo');
    expect((await submit({ innings: 2, over: 2, bucket: '0-5' })).status).toBe(
      201,
    );
    await deps.simulationCoordinator.runDelivery('demo');
    const over = await Over.findOne({ matchId: match._id, innings: 2 });
    expect(await settleOver(over.id)).toBe(true);
    expect(await Prediction.countDocuments({ status: 'void', points: 0 })).toBe(
      2,
    );
    expect(
      (
        await submit({
          innings: 1,
          over: 1,
          bucket: '0-5',
          expectedCycleId: String(match.currentCycleId),
        })
      ).status,
    ).toBe(409);
    expect((await submit({ innings: 1, over: 1, bucket: '0-5' })).status).toBe(
      201,
    );
    expect(
      (await request(app).get('/api/matches/demo/leaderboard')).body.entries,
    ).toEqual([]);
  });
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
