import { z } from 'zod';

const name = z.string().trim().min(1).max(80);
const email = z
  .email()
  .max(254)
  .transform((value) => value.trim().toLowerCase());
const password = z.string().min(8).max(128);

export const signupSchema = z.object({ name, email, password }).strict();

export const loginSchema = z.object({ email, password }).strict();
