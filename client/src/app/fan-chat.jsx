import { useQuery } from '@tanstack/react-query';
import { environment } from '../config/environment.js';

export function FanChat() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['demo', 'chat'],
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `${environment.apiUrl}/matches/demo/chat?limit=25`,
        { signal },
      );
      if (!response.ok) throw new Error('Chat unavailable');
      return response.json();
    },
    refetchInterval: 3000,
  });
  return (
    <section
      className="mx-auto max-w-6xl px-5 pb-16 sm:px-8"
      aria-labelledby="fan-chat-title"
    >
      <h2 id="fan-chat-title" className="text-2xl font-bold">
        Fan chat
      </h2>
      {isPending && <p role="status">Loading messages…</p>}
      {isError && <p role="status">Chat history is temporarily unavailable.</p>}
      {data?.messages.length === 0 && <p>No messages yet.</p>}
      <ul className="mt-4 space-y-3">
        {data?.messages.map((message) => (
          <li
            className="break-words rounded-xl border border-white/10 p-3"
            key={message.id}
          >
            <strong>{message.user.name}</strong>
            <p>{message.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
