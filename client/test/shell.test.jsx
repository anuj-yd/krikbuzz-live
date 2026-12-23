import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppShell } from '../src/app/shell.jsx';

describe('AppShell', () => {
  it('renders the accessible Phase 1 shell', () => {
    render(
      <MemoryRouter>
        <AppShell />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: /every ball/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: /application infrastructure/i,
      }),
    ).toBeInTheDocument();
  });
});
