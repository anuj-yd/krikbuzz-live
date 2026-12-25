import { Queue, Worker } from 'bullmq';
import mongoose from 'mongoose';
import { Ball } from '../models/ball.model.js';
import { Innings } from '../models/innings.model.js';
import { OutboxEvent } from '../models/outbox-event.model.js';
import { AiArtifact } from '../models/ai-artifact.model.js';
import { currentRunRate, formatOvers } from '../cricket/engine.js';
import {
  deliveryLines,
  groundedText,
  inningsHighlights,
} from './ai-grounding.js';

export function jobId(kind, matchId, seq) {
  return `${kind}-${matchId}-${seq}`;
}

export async function processAiJob(
  { kind, matchId, publicId, seq },
  { client, model, logger },
) {
  const id = jobId(kind, matchId, seq);
  if (await AiArtifact.exists({ _id: id })) return;
  const ball = await Ball.findOne({ matchId, seq }).lean().orFail();
  let artifact;
  let status = 'generated';
  if (kind === 'commentary') {
    const candidates = deliveryLines(ball);
    let text = candidates[0];
    try {
      text = await groundedText({
        client,
        model,
        candidates,
        tokenLimit: 80,
        instruction:
          'You are a cricket commentator. Write one concise commentary sentence based only on the supplied delivery data. Never invent player actions, shot direction, crowd reactions, statistics, or match events that are not present in the data.',
        facts: {
          batter: ball.batter,
          bowler: ball.bowler,
          runs: ball.runs,
          extras: ball.extras,
          wicket: ball.wicket,
          over: ball.over,
          delivery: ball.delivery,
          score: ball.score,
        },
      });
    } catch {
      status = 'fallback';
    }
    artifact = { text };
  } else if (kind === 'innings_summary') {
    const { state } = await Innings.findOne({
      matchId,
      cycleId: ball.cycleId,
      number: ball.innings,
    })
      .lean()
      .orFail();
    const facts = {
      runs: state.runs,
      wickets: state.wickets,
      overs: formatOvers(state.legalBalls),
      extras: state.extras,
      runRate: currentRunRate(state.runs, state.legalBalls).toFixed(2),
    };
    const candidates = [
      `The innings ended on ${facts.runs}/${facts.wickets} after ${facts.overs} overs.`,
      `Extras contributed ${facts.extras} runs.`,
      `The innings run rate was ${facts.runRate} runs per over.`,
    ];
    let highlights = candidates;
    try {
      highlights = await inningsHighlights(client, model, facts, candidates);
    } catch {
      status = 'fallback';
    }
    artifact = { highlights };
  } else throw new Error('Unknown AI job kind');
  try {
    await mongoose.connection.transaction(async (session) => {
      if (await AiArtifact.exists({ _id: id }).session(session)) return;
      await AiArtifact.create(
        [
          {
            _id: id,
            kind,
            matchId,
            cycleId: ball.cycleId,
            seq,
            innings: ball.innings,
            status,
            ...artifact,
          },
        ],
        { session },
      );
      await OutboxEvent.create(
        [
          {
            eventId: id,
            type: `${kind}.generated`,
            aggregateType: kind,
            aggregateId: id,
            matchId,
            cycleId: ball.cycleId,
            seq,
            payload: {
              type: kind,
              matchId: publicId,
              cycleId: String(ball.cycleId),
              ballSeq: seq,
              innings: ball.innings,
              status,
              ...artifact,
            },
          },
        ],
        { session },
      );
    });
  } catch (error) {
    if (error.code !== 11000 || !(await AiArtifact.exists({ _id: id })))
      throw error;
  }
  logger.info({ kind, status, seq }, 'AI artifact processed');
}

export function startAiPipeline({
  connection,
  client,
  model,
  logger,
  jobsPerMinute = 30,
  queueName = 'krikbuzz-ai',
}) {
  const queue = new Queue(queueName, { connection });
  const worker = new Worker(
    queueName,
    async (job) => {
      const started = Date.now();
      await processAiJob(job.data, { client, model, logger });
      logger.info(
        {
          kind: job.name,
          latencyMs: Date.now() - job.timestamp,
          processingMs: Date.now() - started,
        },
        'AI job completed',
      );
    },
    {
      connection,
      concurrency: 2,
      limiter: { max: jobsPerMinute, duration: 60_000 },
    },
  );
  queue.on('error', () => logger.warn('AI queue unavailable'));
  worker.on('error', () => logger.warn('AI worker unavailable'));
  worker.on('failed', (job) =>
    logger.warn(
      { kind: job?.name, attempts: job?.attemptsMade },
      'AI job failed',
    ),
  );
  let running;
  const timer = setInterval(() => {
    if (running) return;
    running = (async () => {
      const events = await OutboxEvent.find({
        type: 'ball.persisted',
        status: 'published',
        aiEnqueuedAt: { $exists: false },
      })
        .sort({ _id: 1 })
        .limit(50)
        .lean();
      for (const event of events) {
        const args = {
          matchId: String(event.matchId),
          publicId: event.payload.matchId,
          seq: event.seq,
        };
        const kinds = event.payload.inningsEnded
          ? ['commentary', 'innings_summary']
          : ['commentary'];
        for (const kind of kinds) {
          await queue.add(
            kind,
            { kind, ...args },
            {
              jobId: jobId(kind, args.matchId, args.seq),
              attempts: 3,
              backoff: { type: 'exponential', delay: 1000 },
              removeOnComplete: { age: 86400, count: 10000 },
            },
          );
        }
        await OutboxEvent.updateOne(
          { _id: event._id },
          { $set: { aiEnqueuedAt: new Date() } },
        );
      }
    })()
      .catch(() => logger.warn('AI enqueue scan failed'))
      .finally(() => {
        running = undefined;
      });
  }, 250);
  const metrics = setInterval(() => {
    void queue
      .getJobCounts('waiting', 'active', 'delayed', 'failed')
      .then((counts) => logger.info(counts, 'AI queue depth'))
      .catch(() => logger.warn('AI queue metrics unavailable'));
  }, 30_000);
  return async () => {
    clearInterval(timer);
    clearInterval(metrics);
    await running;
    await worker.close();
    await queue.close();
  };
}
