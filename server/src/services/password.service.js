import bcrypt from 'bcrypt';

export function createPasswordService({ rounds = 12 } = {}) {
  return {
    hash(password) {
      return bcrypt.hash(password, rounds);
    },
    verify(password, passwordHash) {
      return bcrypt.compare(password, passwordHash);
    },
  };
}
