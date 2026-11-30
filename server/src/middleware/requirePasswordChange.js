const ApiError = require("../utils/ApiError");

// Temporary credentials are deliberately unable to reach content, payment,
// admin, or profile endpoints until their owner has replaced the password.
module.exports = function requirePasswordChange(req, res, next) {
  if (!req.user || !req.user.mustChangePassword) return next();
  const path = req.path || "";
  if (path === "/me" || path === "/me/password") return next();
  const err = ApiError.forbidden("You must change your temporary password before continuing.");
  err.code = "PASSWORD_CHANGE_REQUIRED";
  next(err);
};
