import mongoose from 'mongoose';

function players(prefix, names) {
  return names.map((name, index) => ({
    playerId: `${prefix}${index + 1}`,
    name,
    role: index < 5 ? 'batter' : index < 8 ? 'all-rounder' : 'bowler',
  }));
}

export const DEMO_TEAMS = [
  {
    teamId: 'comets',
    name: 'Aurora Comets',
    shortName: 'COM',
    players: players('com-', [
      'Arin Vale',
      'Milo Crest',
      'Kavi North',
      'Theo Quill',
      'Rian Moss',
      'Dev Lumen',
      'Niko Reed',
      'Ilan Frost',
      'Soren Pike',
      'Ari Flint',
      'Leon Hart',
    ]),
  },
  {
    teamId: 'meteors',
    name: 'Harbor Meteors',
    shortName: 'MET',
    players: players('met-', [
      'Evan Shore',
      'Noel Brooks',
      'Oren Wells',
      'Jai Rivers',
      'Luca Bay',
      'Remy Stone',
      'Aman Gale',
      'Finn Marsh',
      'Ciro Dock',
      'Eli Storm',
      'Taj Wave',
    ]),
  },
];

function blankBatters(team) {
  return Object.fromEntries(
    team.players.map((player) => [
      player.playerId,
      {
        playerId: player.playerId,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dismissal: null,
      },
    ]),
  );
}

function blankBowlers(team) {
  return Object.fromEntries(
    team.players.map((player) => [
      player.playerId,
      {
        playerId: player.playerId,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      },
    ]),
  );
}

export function createInningsState({
  inningsNumber,
  battingTeam,
  bowlingTeam,
  target = null,
}) {
  return {
    inningsNumber,
    battingTeamId: battingTeam.teamId,
    bowlingTeamId: bowlingTeam.teamId,
    status: 'live',
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    target,
    strikerId: battingTeam.players[0].playerId,
    nonStrikerId: battingTeam.players[1].playerId,
    currentBowlerId: bowlingTeam.players[8].playerId,
    battingOrder: battingTeam.players.map((player) => player.playerId),
    nextBatterIndex: 2,
    batters: blankBatters(battingTeam),
    bowlers: blankBowlers(bowlingTeam),
  };
}

export function createDemoDocuments({
  matchId = new mongoose.Types.ObjectId(),
  cycleId = new mongoose.Types.ObjectId(),
  cycleNumber = 1,
} = {}) {
  const innings = createInningsState({
    inningsNumber: 1,
    battingTeam: DEMO_TEAMS[0],
    bowlingTeam: DEMO_TEAMS[1],
  });
  return {
    match: {
      _id: matchId,
      publicId: 'demo',
      name: `${DEMO_TEAMS[0].name} vs ${DEMO_TEAMS[1].name}`,
      format: 'T20',
      simulated: true,
      teams: DEMO_TEAMS,
      status: 'live',
      currentCycleId: cycleId,
      currentCycleNumber: cycleNumber,
      currentInnings: innings,
      firstInnings: null,
      nextSeq: 1,
      lastCommittedSeq: 0,
      simulatorFence: 0,
    },
    cycle: {
      _id: cycleId,
      matchId,
      cycleNumber,
      status: 'live',
      startedAt: new Date(),
    },
    innings: { matchId, cycleId, cycleNumber, number: 1, state: innings },
  };
}
