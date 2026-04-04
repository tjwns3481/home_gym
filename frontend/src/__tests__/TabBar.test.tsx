import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import TabBar from '../components/TabBar';

// Helper: render TabBar inside a MemoryRouter at a given initial path
function renderTabBar(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="*" element={<TabBar />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('TabBar', () => {
  it('renders all three tabs', () => {
    renderTabBar('/');
    expect(screen.getByRole('link', { name: /dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /history/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /settings/i })).toBeInTheDocument();
  });

  it('highlights Dashboard tab when on root path', () => {
    renderTabBar('/');
    const dashboardLink = screen.getByRole('link', { name: /dashboard/i });
    expect(dashboardLink).toHaveAttribute('aria-current', 'page');
  });

  it('highlights History tab when on /history path', () => {
    renderTabBar('/history');
    const historyLink = screen.getByRole('link', { name: /history/i });
    expect(historyLink).toHaveAttribute('aria-current', 'page');
  });

  it('highlights Settings tab when on /settings path', () => {
    renderTabBar('/settings');
    const settingsLink = screen.getByRole('link', { name: /settings/i });
    expect(settingsLink).toHaveAttribute('aria-current', 'page');
  });

  it('Dashboard link points to /', () => {
    renderTabBar('/');
    expect(screen.getByRole('link', { name: /dashboard/i })).toHaveAttribute('href', '/');
  });

  it('History link points to /history', () => {
    renderTabBar('/');
    expect(screen.getByRole('link', { name: /history/i })).toHaveAttribute('href', '/history');
  });

  it('Settings link points to /settings', () => {
    renderTabBar('/');
    expect(screen.getByRole('link', { name: /settings/i })).toHaveAttribute('href', '/settings');
  });
});
