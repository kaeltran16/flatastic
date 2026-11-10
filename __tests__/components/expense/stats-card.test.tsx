import React from 'react';
import { render, screen } from '@testing-library/react';
import ExpenseStatsCards from '@/components/expense/stats-card';

const baseProps = {
  totalExpenses: 120,
  yourTotalShare: 40,
  pendingCount: 2,
  yourNetBalance: 0,
  yourBalances: [],
};

describe('ExpenseStatsCards month label', () => {
  it('keeps the default labels without monthLabel', () => {
    render(<ExpenseStatsCards {...baseProps} />);

    expect(screen.getByText('Total This Month')).toBeInTheDocument();
    expect(screen.getByText('Your portion')).toBeInTheDocument();
  });

  it('follows monthLabel when set', () => {
    render(<ExpenseStatsCards {...baseProps} monthLabel="March 2026" />);

    expect(screen.getByText('Total March 2026')).toBeInTheDocument();
    expect(screen.getByText('$120.00')).toBeInTheDocument();
    expect(screen.getByText('Your Share')).toBeInTheDocument();
    expect(screen.getByText('Your portion of March 2026')).toBeInTheDocument();
    expect(screen.getByText('$40.00')).toBeInTheDocument();
    expect(screen.queryByText('Total This Month')).not.toBeInTheDocument();
  });
});
