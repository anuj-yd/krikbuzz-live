import { PushSubscription } from '../models/push-subscription.model.js';

export async function subscribePush({ userId, subscription }) {
  return PushSubscription.findOneAndUpdate(
    { endpoint: subscription.endpoint },
    {
      $set: {
        userId,
        endpoint: subscription.endpoint,
        keys: subscription.keys,
      },
    },
    { upsert: true, new: true },
  );
}

export async function unsubscribePush({ userId, endpoint }) {
  return PushSubscription.deleteOne({ userId, endpoint });
}

export async function notifyWicket({ matchId, seq, summary, sender }) {
  const eventKey = `${matchId}:${seq}`;
  const subscriptions = await PushSubscription.find({
    notifiedEvents: { $ne: eventKey },
  });
  let sent = 0;
  for (const sub of subscriptions) {
    const claimed = await PushSubscription.findOneAndUpdate(
      { _id: sub._id, notifiedEvents: { $ne: eventKey } },
      { $push: { notifiedEvents: { $each: [eventKey], $slice: -50 } } },
      { new: true },
    );
    if (!claimed) continue;
    if (sender) {
      try {
        await sender(sub, {
          title: 'Krikbuzz Live — Wicket!',
          body: summary || `Wicket on delivery #${seq}`,
          url: '/',
        });
        sent += 1;
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await PushSubscription.deleteOne({ _id: sub._id });
        }
      }
    } else {
      sent += 1;
    }
  }
  return sent;
}
