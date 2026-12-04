export function notFoundHandler(request, response) {
  response.status(404).json({
    success: false,
    message: 'Route not found.',
  });
}

export function errorHandler(error, request, response, next) {
  console.error('Unhandled server error:', error);

  if (response.headersSent) {
    return next(error);
  }

  return response.status(500).json({
    success: false,
    message: 'Internal server error.',
  });
}
