import { notifyStaff } from "./_lib/notifyStaff.js";

// Vercel serverless function: POST /api/notify { messageId }
// Called by a resident's device after it sends a message (see _lib/notifyStaff.js)
export default async function handler(req, res) {
  const { status, body } = await notifyStaff(
    { method: req.method, authorization: req.headers.authorization, body: req.body },
    process.env
  );
  res.status(status).json(body);
}
