export function createMatchController({ matchService, simulationCoordinator }) {
  return {
    async list(_request, response) {
      response.status(200).json({ matches: await matchService.list() });
    },
    async details(request, response) {
      response
        .status(200)
        .json({ match: await matchService.get(request.params.id) });
    },
    async balls(request, response) {
      response.status(200).json({
        balls: await matchService.ballsSince(
          request.params.id,
          request.validatedQuery.since,
        ),
      });
    },
    async simulate(request, response) {
      const ball = await simulationCoordinator.runDelivery(request.params.id);
      response
        .status(201)
        .json({ operation: request.validatedBody.operation, ball });
    },
  };
}
