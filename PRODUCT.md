# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users
Built first for its author, intended for anyone who wants a private personal-finance tracker. Typical user pays daily through UPI, cash, debit and credit cards, and logs each transaction by hand soon after paying. They come back to understand where their money went and whether they are on track this month.

## Product Purpose
Trace records income, expenses and transfers across a person's accounts and turns them into insights they can understand at a glance. Success: logging a transaction takes seconds, and opening the app answers "am I okay this month, and where is my money going?" without the user feeling buried in numbers.

## Positioning
Fully offline and private: no sign-up, no bank linking, no cloud, no ads. All data and every insight are computed on the device. Insights are curated (a few meaningful ones, not every number) and visual first.

## Operating Context
Used on a phone, often one-handed right after a payment (shop counter, auto ride, after a UPI scan), and in calmer sessions at home to review the week or month. Payment methods include UPI, cash, debit card, credit card. Manual entry is the only input method for now; faster capture methods may come later.

## Capabilities and Constraints
- Transactions: expense, income, transfer between accounts; category, account, date, optional note.
- Repeating payments: the person says what repeats (or accepts a suggestion) and records each one with a tap when it is due. Nothing is added automatically.
- Accounts (cash, bank, card, wallet), categories, monthly budgets, backup export/import.
- Visual analysis: dashboard, charts and graphs are the primary way of presenting data. Charts must be interactive (tap for detail) and filterable (period, category, account, type).
- Offline only; SQLite via Drizzle; Expo / React Native on Android and iOS.
- Single app currency (default INR).
- Rebuild plan and data rules: `docs/REBUILD_PLAN.md`.

## Brand Commitments
Name: Trace. Must feel like a trustworthy, secure finance app. Minimal, not visually cluttered.

## Evidence on Hand
No real user data, testimonials or metrics. Demo data must be labeled synthetic.

## Product Principles
1. Capture in seconds: amount plus one tap is a complete transaction.
2. Show what matters: curated insights, never a data dump; detail is one tap away, not on screen by default.
3. Visual first: charts and graphs explain, text supports.
4. Money is never wrong: exact amounts, consistent totals, data never silently lost.
5. Private by default: nothing leaves the phone unless the user exports it.

## Accessibility & Inclusion
Amounts and charts must stay readable at large system font sizes; chart meaning must not rely on color alone (labels or patterns plus color).
