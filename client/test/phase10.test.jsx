import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';
import { AppShell } from '../src/app/shell.jsx';

afterEach(cleanup);

describe('Phase 10 Bonus Features', () => {
  it('shows unsupported-browser fallback when SpeechRecognition is unavailable', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AppShell />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const micButton = screen.getByRole('button', { name: /voice question/i });
    fireEvent.click(micButton);
    expect(
      screen.getByText(/voice input is not supported in this browser/i),
    ).toBeInTheDocument();
  });

  it('renders wicket notification bell control', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AppShell />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(
      screen.getByRole('button', { name: /wicket notifications/i }),
    ).toBeInTheDocument();
  });
});
