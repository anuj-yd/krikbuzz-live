export function createAuthController(authService) {
  return {
    async signup(request, response) {
      const result = await authService.signup(request.validatedBody);
      response.status(201).json(result);
    },
    async login(request, response) {
      const result = await authService.login(request.validatedBody);
      response.status(200).json(result);
    },
    me(request, response) {
      response.status(200).json({ user: request.user });
    },
  };
}
