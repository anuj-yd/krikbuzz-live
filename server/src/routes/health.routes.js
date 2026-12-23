import { Router } from 'express';
import { health, ready } from '../controllers/health.controller.js';

export function createHealthRouter(readinessService) {
  const router = Router();
  router.get('/health', health);
  router.get('/ready', ready(readinessService));
  return router;
}
