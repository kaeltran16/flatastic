import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExpenseFilters from '@/components/expense/filter';

const monthOptions = [
  { value: '2026-03', label: 'March 2026' },
  { value: '2026-01', label: 'January 2026' },
];

describe('ExpenseFilters month filter', () => {
  it('lists All time then the given months and reports the choice', async () => {
    const user = userEvent.setup();
    const onMonthChange = jest.fn();
    render(
      <ExpenseFilters
        month="all"
        monthOptions={monthOptions}
        onMonthChange={onMonthChange}
      />
    );

    await user.click(screen.getByRole('combobox', { name: 'Month filter' }));
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['All time', 'March 2026', 'January 2026']);

    await user.click(screen.getByRole('option', { name: 'January 2026' }));
    expect(onMonthChange).toHaveBeenCalledWith('2026-01');
  });

  it('shows a removable badge for the picked month', async () => {
    const user = userEvent.setup();
    const onMonthChange = jest.fn();
    render(
      <ExpenseFilters
        month="2026-03"
        monthOptions={monthOptions}
        onMonthChange={onMonthChange}
      />
    );

    const clear = screen.getByRole('button', { name: 'Clear month filter' });
    expect(clear.parentElement).toHaveTextContent('March 2026');
    await user.click(clear);
    expect(onMonthChange).toHaveBeenCalledWith('all');
  });

  it('Clear All resets the month along with the other filters', async () => {
    const user = userEvent.setup();
    const onMonthChange = jest.fn();
    const onCategoryChange = jest.fn();
    render(
      <ExpenseFilters
        month="2026-03"
        monthOptions={monthOptions}
        onMonthChange={onMonthChange}
        onCategoryChange={onCategoryChange}
      />
    );

    await user.click(screen.getByRole('button', { name: /^Clear All$/ }));
    expect(onMonthChange).toHaveBeenCalledWith('all');
    expect(onCategoryChange).toHaveBeenCalledWith('all');
  });

  it('counts the month on the mobile toggle and shows a Month section', async () => {
    const user = userEvent.setup();
    render(
      <ExpenseFilters
        month="2026-03"
        monthOptions={monthOptions}
        onMonthChange={jest.fn()}
      />
    );

    const toggle = screen.getByRole('button', { name: /Filters/ });
    expect(within(toggle).getByText('1')).toBeInTheDocument();

    await user.click(toggle);
    const label = screen.getByText('Month', { selector: 'label' });
    const section = label.closest('div')!.parentElement!;
    expect(within(section).getByRole('combobox')).toHaveTextContent(
      'March 2026'
    );
  });

  it('renders without month props and shows no month badge', () => {
    render(<ExpenseFilters />);
    expect(
      screen.queryByRole('button', { name: 'Clear month filter' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Month filter' })).toHaveTextContent(
      'All time'
    );
  });
});
