import { useQuery } from '@tanstack/react-query';
import { useSession } from './session.js';
import { api } from './api.js';

export function usePredictions(id) {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ['predictions', id, token],
    enabled: Boolean(token),
    queryFn: ({ signal }) =>
      api(`/matches/${id}/predictions/me`, { token, signal }),
  });
}
