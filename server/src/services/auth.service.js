import { randomUUID } from 'node:crypto';
import { AppError } from '../utils/app-error.js';

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function isDuplicateEmail(error) {
  return (
    error?.code === 11000 && (error.keyPattern?.email || error.keyValue?.email)
  );
}

export function createAuthService({
  userRepository,
  passwordService,
  jwtService,
}) {
  const dummyHash = passwordService.hash(randomUUID());
  return {
    async signup(input) {
      try {
        const passwordHash = await passwordService.hash(input.password);
        const user = await userRepository.create({
          name: input.name,
          email: input.email,
          passwordHash,
          role: 'fan',
        });
        const result = publicUser(user);
        return { token: jwtService.sign(result), user: result };
      } catch (error) {
        if (isDuplicateEmail(error)) {
          throw new AppError('An account with that email already exists', {
            statusCode: 409,
            code: 'EMAIL_IN_USE',
          });
        }
        throw error;
      }
    },

    async login(input) {
      const user = await userRepository.findByEmailWithPassword(input.email);
      const valid = await passwordService.verify(
        input.password,
        user?.passwordHash ?? (await dummyHash),
      );
      if (!user || !valid) {
        throw new AppError('Invalid email or password', {
          statusCode: 401,
          code: 'INVALID_CREDENTIALS',
        });
      }
      const result = publicUser(user);
      return { token: jwtService.sign(result), user: result };
    },

    getPublicUser: publicUser,
  };
}
