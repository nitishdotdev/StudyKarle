const env = require('../config/env');
const logger = require('../utils/logger');

module.exports = function errorHandler(err, req, res, next) {
  if (err && err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({
      success: false,
      message: "Payment screenshot must be 5MB or smaller.",
    });
  }

  const statusCode = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
  const isOperational = err.isOperational === true;

  if (!isOperational) {
    // Keep request identifiers, query values and arbitrary upstream errors out
    // of production log messages. Development retains stack diagnostics.
    logger.error('Unhandled API request (HTTP ' + statusCode + ')', env.isProduction ? undefined : err);
  }

  // A file stream may already be mid-flight (headers sent) when a downstream
  // error arrives — writing a JSON body then throws a second error. Terminate
  // the response cleanly instead.
  if (res.headersSent) {
    return res.end();
  }

  const body = {
    success: false,
    message: isOperational ? err.message : 'Something went wrong. Please try again.'
  };

  // Expose stable application error codes only for operational errors.
  // Never serialize arbitrary codes from unexpected/internal errors (e.g. DB codes).
  if (isOperational && typeof err.code === "string" && err.code.trim()) {
    body.code = err.code;
  }

  if (isOperational && err.details) {
    body.details = err.details;
  }

  if (!env.isProduction && !isOperational) {
    body.stack = err.stack;
  }

  res.status(statusCode).json(body);
};
