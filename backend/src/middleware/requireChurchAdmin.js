// Church-admin-only role check. Use AFTER requireChurchPermission,
// which verifies active membership in the church, rejects the
// platform super_admin, and sets req.churchRoles. Only a member with
// the church_admin role in THIS church passes: secretary (even with
// members.update), money_collector, content_creator, member, and
// platform admin are all denied. Robel's rule: only the church admin
// can change/reset a member's password.
export function requireChurchAdmin(req, res, next) {
  const roles = Array.isArray(req.churchRoles) ? req.churchRoles : [];

  if (!roles.includes("church_admin")) {
    return res.status(403).json({
      success: false,
      message: "Only the church admin can perform this action.",
    });
  }

  return next();
}
