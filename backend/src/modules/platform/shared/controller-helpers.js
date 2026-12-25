export function badRequest(res, message) {
  return res.status(400).json({ success: false, message });
}

export function actor(req) {
  return { actorId: req.user.id, ipAddress: req.ip || null };
}
