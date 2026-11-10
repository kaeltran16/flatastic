# Expense Time Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A month filter on the expenses page that narrows the list, the summary line and the stat cards, and shows a picked person's net unpaid amount for the picked month.

**Architecture:** All logic is browser-side over the already loaded `expenses` list. Month derivation, month filtering and the per-person-per-month netting live in one pure module with unit tests; the filter bar gets a controlled month Select; the stat cards take an optional month label; the page owns the month state and wires the three together.

**Tech Stack:** Next.js 16, React 19, TypeScript, date-fns 4, Radix Select (shadcn), Jest + React Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-11-10-expense-time-filter-design.md`
**Verify:** `A=""; if [ -n "${ARC_VERIFY_CHANGED:-}" ]; then F=""; while IFS= read -r p; do case "$p" in *.ts|*.tsx|*.js|*.jsx) [ -f "$p" ] && F="$F $p";; esac; done < "$ARC_VERIFY_CHANGED"; [ -z "$F" ] && exit 0; A="--findRelatedTests$F --passWithNoTests"; fi; pnpm exec jest $A && exit 0; pnpm exec jest $A || exit 1; echo "jest $A" >> "${ARC_VERIFY_FLAKY:-/dev/null}"`
**Check:** `pnpm exec tsc --noEmit -p .`
**Final:** `pnpm exec jest __tests__/app/expenses/page.test.tsx`

## Decisions beyond the spec (and why)

1. **Pure module at `lib/utils/expense-month.ts`.** `lib/utils/` already holds small pure helpers with tests under `__tests__/lib/utils/`; one file keeps month-key, filtering and netting together since they share the month-key rule.
2. **Month key is `yyyy-MM`, computed as `format(parseISO(date), 'yyyy-MM')`.** The `date` column arrives either as `YYYY-MM-DD` (edit schema regex) or a full ISO instant (the create form writes `date.toISOString()`). `parseISO` reads a date-only string as local midnight (not UTC, unlike `new Date('2026-03-01')`) and an instant as that instant, and `format` renders in local time, so both shapes land in the user's local calendar month as the spec requires.
3. **Month sentinel is the literal `'all'`.** It matches the existing category/status filters (`'all'`), so no new constant is introduced; the filter task runs in parallel with the module task and cannot import one anyway.
4. **The month Select is controlled by the page (`month` prop), unlike category/status which keep their own state in `ExpenseFilters`.** The page needs the month for the list, stats and owed figure and must be able to drop a month that no longer exists; one source of truth avoids the filter and the page disagreeing.
5. **A picked month that disappears from the options (its last expense deleted or re-dated) is treated as All time.** The page derives `activeMonth = monthOptions has month ? month : 'all'` and uses `activeMonth` everywhere (filter prop, list, stats, owed). No effect, no blank Select.
6. **Netting rounds to cents (`Math.round(net * 100) / 100`)** so split residues such as 33.33 + 33.33 + 33.34 do not render "owes you $0.00"; the page treats exactly `0` as "Settled up".
7. **`is_settled: null` counts as unsettled**, matching `fetchExpenses`, which marks an expense pending unless every split is truthy-settled.
8. **The owed figure only counts expenses paid by me or by P.** An expense a third member paid is excluded even if both P and I have splits on it; the payer's own split never counts, since only P's split on my expenses and my split on P's expenses are summed.
9. **Stat card relabel:** with a month picked, "Total This Month" becomes `Total <Month yyyy>` and "Your Share"'s subtitle becomes `Your portion of <Month yyyy>`; the "Your Share" label itself stays. On All time both are unchanged.
10. **New props are optional** (`ExpenseFilters.month/monthOptions/onMonthChange`, `ExpenseStatsCards.monthLabel`) so each component task merges and typechecks before the page task wires them.
11. **Final is a jsdom scenario test of the real `ExpensesPage`, with the data hooks mocked.** The app needs a Supabase login and live household data, the repo has no e2e harness or test credentials, and Playwright is not a project dependency; rendering the actual page component and driving its controls is the closest deterministic end-to-end check available.
12. **Owed-line money format is `$${Math.abs(net).toFixed(2)}`**, matching the existing `Total: $X.XX` summary and stat cards.

## Global Constraints

- No new dependencies. Month labels use date-fns `format` with pattern `'MMMM yyyy'` (e.g. "March 2026").
- No server, database, API or URL changes; month is page state only.
- An expense's month is decided by its `date` field, never `created_at`.
- Exact copy: option "All time"; owed lines "`<Name>` owes you $X in `<Month yyyy>`", "You owe `<Name>` $X in `<Month yyyy>`", "Settled up for `<Month yyyy>`".
- Existing behavior kept: person is picked only via `BalancesSummary` rows; Pending card counts the filtered list; Clear All does not clear the person filter (unchanged).

## Review Focus

1. **Expense `date` stored as a full ISO instant near midnight** (create form writes `toISOString()`): it must land in the local month of that instant, and a `YYYY-MM-DD` string must not shift a month in negative-offset time zones. Tests in Task 1.
2. **Picked month vanishes** (last expense of the month deleted): page falls back to All time, Select shows "All time", no stale badge. Test in Task 4.
3. **Cent residue** (e.g. 0.1 + 0.2 vs 0.3): net reads as exactly 0 and the page shows "Settled up", never "owes you $0.00". Tests in Task 1 and Task 4.
4. **Third-party payer:** an expense paid by another member with splits for both P and me does not move the P/me figure. Test in Task 1.
5. **Person picked with All time:** no owed line, only "N of M expenses"; owed line appears only when both are picked. Test in Task 4.

---

### Task 1: Pure month and netting helpers
**Depends on:** none
**Files:** `lib/utils/expense-month.ts`, `__tests__/lib/utils/expense-month.test.ts`

**Interfaces (produces, used by Task 4):**
```ts
// lib/utils/expense-month.ts
import { ExpenseWithDetails } from '@/lib/supabase/types';
export interface MonthOption { value: string; label: string } // value 'yyyy-MM'
export function getMonthKey(date: string): string;                  // 'yyyy-MM', local time
export function currentMonthKey(now?: Date): string;                // default new Date()
export function formatMonthLabel(monthKey: string): string;         // 'March 2026'
export function listExpenseMonths(expenses: Pick<ExpenseWithDetails, 'date'>[]): MonthOption[]; // distinct, newest first
export function isExpenseInMonth(expense: Pick<ExpenseWithDetails, 'date'>, monthKey: string): boolean;
export function netUnpaidForPersonInMonth(
  expenses: Pick<ExpenseWithDetails, 'date' | 'paid_by' | 'splits'>[],
  currentUserId: string,
  personId: string,
  monthKey: string
): number; // >0 person owes me, <0 I owe person, rounded to cents
```

- [ ] **Step 1: Write failing tests** in `__tests__/lib/utils/expense-month.test.ts` (build instants with `new Date(y, m, d, h, min).toISOString()` so tests pass in any TZ):
  - `getMonthKey('2026-03-01')` → `'2026-03'`; `getMonthKey('2026-03-31')` → `'2026-03'`.
  - `getMonthKey(new Date(2026, 2, 1, 0, 30).toISOString())` → `'2026-03'`; `getMonthKey(new Date(2026, 1, 28, 23, 30).toISOString())` → `'2026-02'`.
  - `currentMonthKey(new Date(2026, 10, 10))` → `'2026-11'`.
  - `formatMonthLabel('2026-03')` → `'March 2026'`.
  - `listExpenseMonths` over dates `2026-01-05, 2026-03-02, 2026-01-20, 2025-12-31` → values `['2026-03','2026-01','2025-12']`, labels `['March 2026','January 2026','December 2025']`; `[]` → `[]`.
  - `isExpenseInMonth({date:'2026-03-31'}, '2026-03')` true, `({date:'2026-04-01'}, '2026-03')` false.
  - `netUnpaidForPersonInMonth`, me = `u1`, P = `u2`, month `2026-03`:
    - positive: I paid, P split 40 unsettled → `40`.
    - negative: P paid, my split 25 unsettled → `-25`.
    - mixed: 40 owed to me, 25 owed by me → `15`.
    - zero: 30 each way → `0`.
    - settled splits excluded: P split 40 with `is_settled: true` → `0`; `is_settled: null` counts as unsettled.
    - outside month excluded: same unsettled split dated `2026-04-01` and `2026-02-28` → `0`.
    - third-party payer excluded: `u3` paid, splits u1 10 and u2 10 → `0`.
    - payer's own split ignored: I paid, splits u1 50 and u2 50 → `50`.
    - cent residue: P owes 0.1 and 0.2, I owe 0.3 → `toBe(0)`.
- [ ] **Step 2:** Run `pnpm exec jest __tests__/lib/utils/expense-month.test.ts`; expect FAIL (module not found).
- [ ] **Step 3:** Implement the module per Interfaces and Decisions 2, 6, 7, 8 using date-fns `parseISO`, `parse`, `format`.
- [ ] **Step 4:** Run the same test; expect PASS. Run `pnpm exec tsc --noEmit -p .`; expect exit 0.

**Acceptance:** every case above passes; no React or Supabase import in the module beyond the `ExpenseWithDetails` type.

### Task 2: Month Select in the filter bar
**Depends on:** none
**Files:** `components/expense/filter.tsx`, `__tests__/components/expense/filter.test.tsx`

**Interfaces (produces, used by Task 4):** new optional props on `ExpenseFiltersProps`:
```ts
month?: string;                                   // 'all' | 'yyyy-MM', controlled; default 'all'
monthOptions?: { value: string; label: string }[]; // newest first; default []
onMonthChange?: (month: string) => void;
```

Design (Decisions 3, 4, 10): month is controlled, no internal month state. A Select beside status on desktop and a "Month" section with its own Clear button in the mobile drawer, both listing "All time" (value `'all'`) first, then `monthOptions` in the order given. When `month !== 'all'`, a removable badge shows the option's label with a `Calendar` lucide icon and a close button `aria-label="Clear month filter"`; the month counts in `hasActiveFilters` and `activeFiltersCount`; Clear All calls `onMonthChange('all')` alongside its existing resets.

- [ ] **Step 1: Write failing tests** in `__tests__/components/expense/filter.test.tsx` with `monthOptions = [{value:'2026-03',label:'March 2026'},{value:'2026-01',label:'January 2026'}]`:
  - `month='all'`: opening the desktop month Select lists `All time`, `March 2026`, `January 2026` in that order; choosing `January 2026` calls `onMonthChange('2026-01')`.
  - `month='2026-03'`: a badge with text `March 2026` is shown; clicking `Clear month filter` calls `onMonthChange('all')`.
  - `month='2026-03'`: clicking `Clear All` calls `onMonthChange('all')` (and still calls `onCategoryChange('all')`).
  - `month='2026-03'`: the mobile `Filters` toggle shows count `1`; opening it shows a `Month` section whose Select reflects March 2026.
  - no month props passed: renders without a month badge and `onMonthChange` is never required (existing usage keeps working).
- [ ] **Step 2:** Run `pnpm exec jest __tests__/components/expense/filter.test.tsx`; expect FAIL.
- [ ] **Step 3:** Implement in `components/expense/filter.tsx` following the existing category/status markup.
- [ ] **Step 4:** Run the same test; expect PASS. Run `pnpm exec tsc --noEmit -p .`; expect exit 0.

**Acceptance:** tests above pass; existing category/status/search/person badges unchanged. Final scenario steps 1 and 6 (Task 4) exercise this control on the real page.

### Task 3: Stat cards follow a month label
**Depends on:** none
**Files:** `components/expense/stats-card.tsx`, `__tests__/components/expense/stats-card.test.tsx`

**Interfaces (produces, used by Task 4):** new optional prop `monthLabel?: string` on `ExpenseStatsCardsProps`.

Design (Decision 9): `monthLabel` set → first quick stat label `Total ${monthLabel}`, "Your Share" subtitle `Your portion of ${monthLabel}`; unset → `Total This Month` and `Your portion` as today. Values still come from `totalExpenses` / `yourTotalShare`; the Pending card and Net Balance hero are untouched.

- [ ] **Step 1: Write failing tests** in `__tests__/components/expense/stats-card.test.tsx` (`yourBalances=[]`, `yourNetBalance=0`):
  - without `monthLabel`: shows `Total This Month` and `Your portion`.
  - with `monthLabel='March 2026'`, `totalExpenses=120`, `yourTotalShare=40`: shows `Total March 2026`, `$120.00`, `Your Share`, `Your portion of March 2026`, `$40.00`; `Total This Month` is absent.
- [ ] **Step 2:** Run `pnpm exec jest __tests__/components/expense/stats-card.test.tsx`; expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same test; expect PASS. Run `pnpm exec tsc --noEmit -p .`; expect exit 0.

**Acceptance:** tests above pass. Final scenario steps 2 and 3 (Task 4) show both labels on the real page.

### Task 4: Wire the month filter, owed line and stats on the expenses page
**Depends on:** Task 1 (uses the month helpers and netting), Task 2 (uses the month props on ExpenseFilters), Task 3 (uses monthLabel on ExpenseStatsCards)
**Files:** `app/expenses/page.tsx`, `__tests__/app/expenses/page.test.tsx`

Design (Decisions 4, 5, 6, 12; spec "What the month filter applies to", "The owed figure", "Where the owed figure shows", "Stat cards"):
- State `monthFilter` (default `'all'`); `monthOptions = listExpenseMonths(expenses ?? [])`; `activeMonth` derived per Decision 5.
- `filteredExpenses` additionally drops expenses not in `activeMonth` when it is not `'all'` (AND with the existing filters).
- `filteredStats.totalExpenses` / `yourTotalShare` count `filteredExpenses` in `statsMonth = activeMonth === 'all' ? currentMonthKey() : activeMonth` by `isExpenseInMonth` (by `date`, replacing the `created_at` check). `pendingExpenses` and `filteredTotal` unchanged.
- Owed figure: when `balanceFilterUserId` and `activeMonth !== 'all'`, `netUnpaidForPersonInMonth(expenses, currentUser.id, balanceFilterUserId, activeMonth)` over the full `expenses` list (ignores search/category/status).
- Results summary shows when any filter including the month is active, and when the owed figure exists adds the exact owed copy (Global Constraints) using the person's `full_name` (existing `'Unknown'` fallback) and `formatMonthLabel(activeMonth)`.
- Pass `month={activeMonth}`, `monthOptions`, `onMonthChange={setMonthFilter}` to `ExpenseFilters`; `monthLabel={activeMonth === 'all' ? undefined : formatMonthLabel(activeMonth)}` to `ExpenseStatsCards`.

This task's test file is the plan's **Final** scenario. Render the real `ExpensesPage`, mocking `@/hooks/use-expense` (`useExpenses`), `@/hooks/use-balance` (`useBalances`) and `@/hooks/use-household-member` (`useHouseholdMembers`), plus whatever child components' hooks need mocking to render. Me = `u1`, Alex = `u2`, Sam = `u3`. Build fixtures relative to today with Task 1's `currentMonthKey()`/`formatMonthLabel` so the test does not depend on the run date: current month `CUR`, previous month `PREV`. Include an expense dated in `PREV` with `created_at` in `CUR` (proves stats count by `date`). Give `useBalances` balances rows for Alex and Sam so their `BalancesSummary` rows can be clicked.

- [ ] **Step 1: Write the failing scenario** in `__tests__/app/expenses/page.test.tsx`, one `it` per step:
  1. *Pick a month:* choose `PREV`'s label in the month Select → list shows only `PREV` expenses, summary reads `<n> of <total> expenses`, month badge shows the label.
  2. *Stats follow the month:* with `PREV` picked, cards show `Total <PREV label>` with `PREV`'s total and my share.
  3. *All time stats:* with no month, cards show `Total This Month` with only `CUR`-dated totals; the `PREV`-dated, `CUR`-created expense is not counted.
  4. *Owed line:* click Alex's balance row and pick `PREV` → `Alex owes you $X in <PREV label>`; a fixture where I owe Sam → `You owe Sam $Y in <PREV label>`; a fixture where unsettled amounts cancel (including a 0.1 + 0.2 vs 0.3 case) → `Settled up for <PREV label>`.
  5. *Owed ignores other filters:* with Alex + `PREV` picked, choose a category that hides some of Alex's expenses → the list shrinks but the owed amount is unchanged.
  6. *Clear All:* with a month picked, Clear All → Select back to `All time`, month badge gone, all expenses listed.
  7. *Person without month:* Alex picked, month All time → summary shows `of` count and no `owes`/`Settled up` text.
  8. *Vanished month:* pick `PREV`, then rerender with `useExpenses` returning no `PREV` expenses → month treated as All time (no month badge, list shows all, `Total This Month`).
- [ ] **Step 2:** Run `pnpm exec jest __tests__/app/expenses/page.test.tsx`; expect FAIL.
- [ ] **Step 3:** Implement the page changes above.
- [ ] **Step 4:** Run the same test; expect PASS. Run `pnpm exec tsc --noEmit -p .`; expect exit 0.

**Acceptance:** all eight scenario steps pass; this file is the Final command.
