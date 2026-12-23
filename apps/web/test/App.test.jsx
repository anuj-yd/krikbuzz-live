import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App.jsx';

describe('App', () => {
  it('renders the accessible phase-one product shell', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: /every ball/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('article')).toHaveTextContent('Demo match');
    expect(
      screen.getByLabelText('Planned match centre features'),
    ).toBeInTheDocument();
  });
});
