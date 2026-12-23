# Krikbuzz Live Cricket Rules

## Rules profile

The simulator uses a simplified, internally consistent two-innings T20 format. Each team has 11 named players, each innings permits at most 20 overs and 10 wickets, and the second innings chases the first-innings score plus one. Every persisted ball event applies exactly one deterministic scoring transition.

## Delivery classification

A legal delivery is a normal ball, bye, leg bye, or wicket event that is neither a wide nor a no-ball. It increments the innings legal-ball count and the current over legal-ball count.

An illegal delivery is a wide or no-ball. It contributes runs but does not increment legal-ball counts. It still increments the event `delivery` ordinal within the over and consumes a global `seq`.

### Runs and extras

| Event               | Batter runs |            Extras | Legal ball |     Bowler conceded runs |
| ------------------- | ----------: | ----------------: | ---------- | -----------------------: |
| Normal scoring shot |         0–6 |                 0 | Yes        |              Batter runs |
| Wide                |           0 |   At least 1 wide | No         |            All wide runs |
| No-ball off bat     |         0–6 | Exactly 1 no-ball | No         | Batter runs plus no-ball |
| Bye                 |           0 |          1–4 byes | Yes        |                        0 |
| Leg bye             |           0 |      1–4 leg byes | Yes        |                        0 |
| Dot ball            |           0 |                 0 | Yes        |                        0 |

Only one extra type is supported per delivery. `runs.total` always equals batter runs plus extra runs.

## Strike rotation

After all runs on a delivery are complete, strike changes when the total number of physically run runs is odd. For this simplified model, batter runs, byes, leg byes, and multi-run wides/no-balls use the event total for parity. At the end of every completed over, strike changes again. If a wicket replaces the striker, the incoming batter occupies the dismissed batter's end after run parity is applied; crossed-batter law variations are not modeled.

## Wickets

Supported dismissals are `bowled`, `caught`, `lbw`, `runOut`, and `stumped`.

- Bowled, caught, and lbw are valid only on legal deliveries and are credited to the bowler.
- Stumped is valid on a legal delivery or wide, never on a no-ball, and is credited to the bowler.
- Run out may occur on legal balls, wides, or no-balls and is not credited to the bowler.
- No bowled, caught, or lbw wicket is valid on a no-ball.
- A wicket increments team wickets only if valid and if fewer than 10 wickets have already fallen.

The simulator never emits mutually contradictory combinations. The scoring service rejects invalid combinations even if a caller attempts to construct one.

## Overs and innings

An over completes immediately after its sixth legal delivery unless the innings completes on that delivery. Its run total includes every event assigned to the over, including illegal deliveries. Over notation is derived as `floor(legalBalls / 6).(legalBalls % 6)` and is never represented as a decimal number.

The first innings completes when any condition is met:

- 120 legal balls have been delivered.
- 10 wickets have fallen.
- An administrative abandonment is recorded.

The second innings completes when:

- The batting side reaches or exceeds the target, immediately after the scoring event.
- 120 legal balls have been delivered.
- 10 wickets have fallen.
- It is administratively abandoned.

When the chase completes early, remaining overs are not created. The winner is the chasing team if it reaches target; otherwise the defending team wins when the chase ends below target. Equal scores after a completed chase are recorded as a tie; no Super Over is simulated.

## Run rate

Current run rate is `runs * 6 / legalBalls`, rounded for display to two decimals but stored/calculated from integer totals. Before any legal ball, run rate is `0.00`. Required run rate in a chase is `max(target - runs, 0) * 6 / max(120 - legalBalls, 1)`.

## Batter statistics

- Runs increase only by `runs.batter`.
- Balls faced increase on every legal delivery faced, including a legal wicket, except a wide.
- For this simplified model, a no-ball does not count as a ball faced.
- Fours and sixes increase only when batter runs equal exactly four or six.
- Strike rate is `runs * 100 / balls`, or zero before facing a ball.
- Dismissal details record the dismissal type, bowler where applicable, and ball sequence.

## Bowler statistics

- Legal balls increase only for legal deliveries.
- Runs conceded include batter runs, wides, and no-balls; byes and leg byes are excluded.
- Bowler wickets include bowled, caught, lbw, and stumped; run outs are excluded.
- Economy is `runsConceded * 6 / legalBalls`, or zero before a legal ball.
- Wides and no-balls are tracked separately.

## Prediction rules

Users predict the total runs scored in an over using `0-5`, `6-10`, or `11+`. Prediction acceptance is atomic with the over state check. An over locks before its first event is persisted, including an illegal first delivery.

For a normally completed six-legal-ball over, bucket the over total and award:

- 10 points for the exact bucket.
- 3 points for an adjacent bucket (`0-5` versus `6-10`, or `6-10` versus `11+`).
- 0 points for non-adjacent buckets.

Settlement updates predictions and leaderboard entries in one transaction and is idempotent.

If the innings ends during an over because a chase succeeds or 10 wickets fall, the over is `completed` and settled using the actual runs scored. If the match or innings is administratively abandoned before normal sporting completion, every pending prediction for the incomplete over is `void`, awards zero points, and increments the leaderboard void count. Unstarted future-over predictions are also void. A crash does not void an over; recovery continues it.

## Unsupported edge cases

The initial ruleset intentionally excludes free hits, penalty runs, overthrows, boundary catches with substitutions, retired hurt/out, timed out, obstructing the field, hit wicket, double wickets, reviewed decisions, dead balls, short runs, five- or seven-ball overs, rain/DLS targets, Super Overs, powerplays, bowler quota enforcement, concussion substitutes, crossed-batter law variants, and simultaneous mixed extra types. Unsupported events must be rejected rather than approximated silently.
