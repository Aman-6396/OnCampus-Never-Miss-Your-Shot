export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.originalUrl}` }
  });
}

export function errorHandler(err, _req, res, _next) {
  const status = err.status || (err.name === 'ValidationError' ? 400 : 500);
  const code = err.code || (status === 400 ? 'VALIDATION_ERROR' : 'SERVER_ERROR');

  if (status >= 500) console.error('[error]', err);

  res.status(status).json({
    success: false,
    error: {
      code,
      message: status >= 500 && !err.expose ? 'Something went wrong on our end. Try again.' : err.message,
      ...(err.details ? { details: err.details } : {})
    }
  });
}
