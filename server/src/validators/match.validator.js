import { z } from 'zod';

export const ballsQuerySchema = z
  .object({ since: z.coerce.number().int().min(0).default(0) })
  .strict();
export const simulationSchema = z
  .object({ operation: z.literal('delivery').default('delivery') })
  .strict();
