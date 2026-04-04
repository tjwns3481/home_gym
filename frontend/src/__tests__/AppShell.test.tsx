import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AppShell from '../components/AppShell';

function renderAppShell(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="*" element={<AppShell><div data-testid="child-content">Page Content</div></AppShell>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('AppShell', () => {
  it('renders the HomeLift header', () => {
    renderAppShell('/');
    expect(screen.getByText('HomeLift')).toBeInTheDocument();
  });

  it('renders child content', () => {
    renderAppShell('/');
    expect(screen.getByTestId('child-content')).toBeInTheDocument();
  });

  it('shows tab bar on Dashboard route', () => {
    renderAppShell('/');
    expect(screen.getByRole('navigation', { name: /tab navigation/i })).toBeInTheDocument();
  });

  it('shows tab bar on History route', () => {
    renderAppShell('/history');
    expect(screen.getByRole('navigation', { name: /tab navigation/i })).toBeInTheDocument();
  });

  it('shows tab bar on Settings route', () => {
    renderAppShell('/settings');
    expect(screen.getByRole('navigation', { name: /tab navigation/i })).toBeInTheDocument();
  });

  it('hides tab bar on /workout route', () => {
    renderAppShell('/workout');
    expect(screen.queryByRole('navigation', { name: /tab navigation/i })).not.toBeInTheDocument();
  });

  it('hides tab bar on /session/:id route', () => {
    renderAppShell('/session/42');
    expect(screen.queryByRole('navigation', { name: /tab navigation/i })).not.toBeInTheDocument();
  });
});
