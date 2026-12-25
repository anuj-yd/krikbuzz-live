export function updateBallFeed(balls, event) {
  if (event.type === 'commentary') {
    return balls.map((ball) =>
      ball.seq === event.ballSeq ? { ...ball, commentary: event.text } : ball,
    );
  }
  if (event.type !== 'ball' || balls.some((ball) => ball.seq === event.seq))
    return balls;
  return [event, ...balls].slice(0, 20);
}
