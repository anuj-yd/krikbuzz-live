import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { AppShell } from '../src/app/shell.jsx';
import { FanChat } from '../src/app/fan-chat.jsx';

describe('AppShell', () => {
  it('renders chat text and display names without interpreting markup', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    });
    const text = '<img src=x onerror=alert(1)>';
    queryClient.setQueryData(['demo', 'chat'], {
      messages: [{ id: 'fixture', user: { name: '<b>Fan</b>' }, text }],
    });
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <FanChat />
      </QueryClientProvider>,
    );
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByText('<b>Fan</b>')).toBeInTheDocument();
    expect(container.querySelector('img, b')).toBeNull();
  });
  it('renders the live match centre shell', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AppShell />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(
      screen.getByRole('region', { name: /live match scoreboard/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /ball-by-ball/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /predict next over/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /ask the match/i }),
    ).toBeInTheDocument();
  });
});
