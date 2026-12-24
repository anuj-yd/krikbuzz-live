export function createMatchRepository({ MatchModel, BallModel }) {
  return {
    list() {
      return MatchModel.find({}).sort({ publicId: 1 }).lean().exec();
    },
    findByPublicId(publicId, session = null) {
      return MatchModel.findOne({ publicId }).session(session).exec();
    },
    findBallsSince(matchId, since) {
      return BallModel.find({ matchId, seq: { $gt: since } })
        .sort({ seq: 1 })
        .lean()
        .exec();
    },
  };
}
