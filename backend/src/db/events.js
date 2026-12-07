import { ObjectId } from "mongodb";
import { events, nowDate } from "./index.js";

const toEvent = (doc) => ({
  id: doc._id,
  lead_id: doc.lead_id ?? null,
  type: doc.type,
  data: doc.data ?? null,
  created_at: doc.created_at.toISOString(),
});

export async function log(leadId, type, data) {
  const _id = new ObjectId().toHexString();
  await events().insertOne({
    _id,
    lead_id: leadId,
    type,
    data: data ?? null,
    created_at: nowDate(),
  });
  return _id;
}

/** How many different leads you contacted or snoozed since `since` (undone ones excluded). */
export async function countLeadsHandledSince(since, types) {
  const ids = await events().distinct("lead_id", { type: { $in: types }, created_at: { $gte: since }, "data.undone": { $ne: true } });
  return ids.length;
}

export async function findById(id) {
  const doc = await events().findOne({ _id: id });
  return doc ? toEvent(doc) : null;
}

/** Marks an event as undone, once. Returns false when it already was. */
export async function markUndone(id) {
  const result = await events().updateOne({ _id: id, "data.undone": { $ne: true } }, { $set: { "data.undone": true } });
  return result.modifiedCount === 1;
}

export async function listForLead(leadId, limit = 100) {
  const docs = await events()
    .find({ lead_id: leadId })
    .sort({ created_at: -1, _id: -1 })
    .limit(limit)
    .toArray();

  return docs.map(toEvent);
}
