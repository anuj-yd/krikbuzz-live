import mongoose from 'mongoose';
import { createDemoDocuments } from '../cricket/demo-match.js';

export function createDemoMatchService({
  MatchModel,
  MatchCycleModel,
  InningsModel,
}) {
  return {
    async ensure() {
      const existing = await MatchModel.findOne({ publicId: 'demo' }).exec();
      if (existing) return existing;
      const documents = createDemoDocuments();
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          await MatchModel.create([documents.match], { session });
          await MatchCycleModel.create([documents.cycle], { session });
          await InningsModel.create([documents.innings], { session });
        });
      } catch (error) {
        if (error?.code !== 11000) throw error;
      } finally {
        await session.endSession();
      }
      return MatchModel.findOne({ publicId: 'demo' }).exec();
    },
  };
}
