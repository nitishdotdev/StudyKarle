const ApiError = require("../utils/ApiError");
const { MAX_UPLOAD_BYTES } = require("../config/constants");

// A form can include bounded multipart framing and metadata in addition to
// the file bytes. Require a known size so buffering never starts unbounded.
const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024;
const admissionState = Symbol("adminUploadAdmission");
function createAdminUploadAdmission({
  maximumRequestBytes = MAX_REQUEST_BYTES,
  maximumConcurrent = 1,
} = {}) {
  let active = 0;

  function admit(req, res, next) {
    const raw = req.headers["content-length"];
    if (typeof raw !== "string" || !/^[0-9]{1,12}$/.test(raw)) {
      return next(new ApiError(411, "A known upload request size is required."));
    }
    const length = Number(raw);
    if (!Number.isSafeInteger(length) || length > maximumRequestBytes) {
      return next(new ApiError(413, "The combined note upload is too large."));
    }
    if (active >= maximumConcurrent) {
      res.setHeader("Retry-After", "30");
      return next(new ApiError(429, "Another note upload is still processing. Please try again shortly."));
    }
    active += 1;
    const state = { processing: false, released: false };
    req[admissionState] = state;
    function release() {
      if (state.released) return;
      state.released = true;
      active -= 1;
    }
    state.release = release;
    // For rejection during parsing/validation, free the slot on completion
    // or cancellation. Once the service begins, retain the slot until its
    // promise settles even if the browser has disconnected.
    const releaseBeforeProcessing = () => {
      if (!state.processing) release();
    };
    res.once("finish", releaseBeforeProcessing);
    res.once("close", releaseBeforeProcessing);
    return next();
  }

  function run(handler) {
    return function admittedHandler(req, res, next) {
      const state = req[admissionState];
      if (!state || state.released) {
        return next(ApiError.badRequest("The upload request has ended."));
      }
      state.processing = true;
      return Promise.resolve()
        .then(() => handler(req, res, next))
        .catch(next)
        .finally(state.release);
    };
  }

  return { admit, run };
}

module.exports = { createAdminUploadAdmission, MAX_REQUEST_BYTES };
