function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  const code = err.code || (status === 400 ? "VALIDATION_ERROR" : status === 429 ? "RATE_LIMITED" : status === 502 ? "CHAIN_ERROR" : "INTERNAL_ERROR");

  // Safe logging: no secrets
  console.error(`[API Error] ${req.method} ${req.url} - Status: ${status}, Code: ${code}, Message: ${err.message}`);

  res.status(status).json({
    error: {
      code,
      message: err.message,
      ...(err.details ? { details: err.details } : {})
    }
  });
}

module.exports = errorHandler;
