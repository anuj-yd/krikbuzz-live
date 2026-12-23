export function health(_request, response) {
  response.status(200).json({ status: 'ok' });
}

export function ready(readinessService) {
  return async function readinessController(_request, response, next) {
    try {
      const result = await readinessService.check();
      response.status(result.ready ? 200 : 503).json({
        status: result.ready ? 'ok' : 'unavailable',
        dependencies: result.dependencies,
      });
    } catch (error) {
      next(error);
    }
  };
}
