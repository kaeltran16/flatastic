# Expense time filter

## Intent

See what one person owes me within a given month. Pick a month and a person, and the expenses page shows that person's net unpaid amount for that month.

## Context (what exists today)

- `app/expenses/page.tsx` loads every household expense via `useExpenses` (`fetchExpenses` in `hooks/use-expense.ts`, ordered by `date` desc) and filters them in the browser in a `useMemo` by person, search, category and status.
- `components/expense/filter.tsx` renders the controls: desktop Selects, the same Selects in a mobile drawer, a removable badge per active filter, and Clear All.
- The person filter is set by clicking a row in `BalancesSummary`; it shows every expense the person paid or was split on.
- Each expense has a user-chosen `date` and a `created_at`.
- Balances (`hooks/use-balance.ts`) are net per pair of members across all time; settling pays the net amount through an RPC that clears both directions.
- The "Total This Month" and "Your Share" stat cards are computed from the filtered list (`filteredStats` from `filteredExpenses`), so they follow person, search, category and status, narrowed to expenses with `created_at` on or after the first of the current month. The Pending card counts the filtered list.
- When any filter is active, a summary line above the list shows "N of M expenses" and the filtered total (full expense amounts).

## Goals

1. A month filter on the expenses page that narrows the whole page, like category and status.
2. With both a person and a month picked, show that person's net unpaid amount for the month.
3. The stat cards follow the picked month.

## Non-goals

- Arbitrary date ranges, presets, or multi-month spans.
- Persisting the filter in the URL or across visits.
- Any server, database or API change; filtering stays in the browser over already loaded data.
- Changing how all-time balances or settling work.

## Design

### Which date decides the month

An expense belongs to the month of its `date` field (the date chosen in the expense form), not `created_at`, so a bill entered late still lands in its month. Months are calendar months in the user's local time.

### The month control

A Select beside category and status, on desktop and in the mobile drawer:

- Options: "All time" (default), then each month that has at least one expense, newest first, labelled like "March 2026" (date-fns `format`).
- The month list is derived from the loaded expenses.
- An active month shows as a removable badge like the other filters, counts in the active-filter count, and is reset by Clear All.

### What the month filter applies to

The month filter narrows the whole expense list and the filtered total, combining with search, category, status and person filters as they do with each other (AND).

The person is still picked only by clicking their row in `BalancesSummary`; no new person control. People with a zero all-time balance cannot be picked, which is accepted: with nothing owed overall there is nothing to collect.

### The owed figure

For a picked person P and month M, from the current user's point of view:

```
net = sum(P's unsettled split amounts on expenses I paid, dated in M)
    - sum(my unsettled split amounts on expenses P paid, dated in M)
```

Settled splits are excluded. Expenses outside M are excluded. This is the same netting rule as the all-time balance row.

The figure ignores search, category and status filters: it is computed from the full expense list by person and month only, so it answers what the person owes for the month whatever the list is narrowed to. (Agent's call)

### Where the owed figure shows

When both a person and a month are picked, the results summary line above the list (today "N of M expenses · Total") adds:

- net > 0: "Alex owes you $X in March 2026"
- net < 0: "You owe Alex $X in March 2026"
- net = 0: "Settled up for March 2026"

The summary line appears whenever any filter, including the month, is active.

No caveat for partial payments. `settle_payment` applies partial payments to the largest splits first, not by date, so a payment meant for one month may reduce another month's splits. The figure shows what is still unpaid on splits dated in the month, and across months it still sums to the all-time balance. Accepted as is.

### Stat cards

- With a month picked, "Total This Month" and "Your Share" show that month and relabel to it (e.g. "Total March 2026").
- On All time they show the current calendar month, as today.
- They keep following the other active filters (person, search, category, status) as they do today; the month is one more narrowing of `filteredExpenses`. (Agent's call)
- Both count by expense `date` (changing from `created_at`), the same date that decides the month filter.
- The Pending card is unchanged (it already counts the filtered list).

## Left to the builder

- Put month-key derivation, month filtering and the net-unpaid-for-a-person-and-month calculation in small pure functions with unit tests: net positive, negative and zero; settled splits excluded; expenses outside the month excluded; month boundaries in local time.
- The month value is page state like the other filters, not in the URL.
- Month labels use date-fns `format`. No new dependencies.
