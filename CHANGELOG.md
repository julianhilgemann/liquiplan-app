# Changelog

<!-- This file is written by `node scripts/changelog.mjs` from src/app/i18n/changelog.js: edit that file, not these lines. -->

What changed in Liquiplan for the people who use it, newest release first. The app shows the same list, in German and in English, in its handbook under *What's new*.

Version numbers are MAJOR.MINOR, with a third number for a release that only fixes things. MINOR goes up with every release that adds or changes something users see, MAJOR only when saved inputs or exported JSON stop working with the new version.

## 2.1 · Calmer on the phone

*27 December 2026*

- **New:** After a change to the inputs, “Undo” beside “Optimise” brings back the inputs of the last calculation. The result is current again without a new run. “Restore” brings the changes back.
- **New:** After loading the demo scenario, the wizard shows what comes next: “Go to the analysis” leads straight there.
- **Improved:** Numbers have the same precision everywhere: amounts in whole euros, percentages and percentage points with two decimals. The exports still hold the cents.
- **Improved:** Legends are below their chart.
- **Improved:** On a phone, controls respond only to a tap and do not stay tinted afterwards. A swipe that starts on a chart scrolls the page.
- **Improved:** The grey mark of a selected deposit stands clear of the lines of its row.
- **Fixed:** A chart’s tooltip lay over the navigation and stayed while scrolling. It now stays inside its chart and goes away on scrolling.
- **Fixed:** Nothing jumps any more when switching between year and month, between “Available” and “Total wealth”, when showing maturities, or at the first overridden value in the monthly grid.

## 2.0 · New design

*22 December 2026*

- **New:** A new look for the whole app, light and dark from one mould: tiles, calm surfaces, larger type and blue as the one colour for what matters most. All views are built from the same parts.
- **New:** The overview answers the three main questions first: until when the money lasts, with one dot per month, what to do next, and what the plan gains.
- **New:** A timeline to explore: balances, every deposit and the money coming back on one shared month axis. Pointing or tapping reads a month, a click holds it, the arrow keys move on.
- **New:** On a phone, inputs and menu are always at the bottom right, Optimise takes the full width, and results come before tables.
- **Improved:** Plain words: minimum liquidity instead of buffer, waiting time instead of safety lead, step size instead of denomination, “Always the highest rate” instead of “Naive rate maximiser”. T\* appears only in the handbook, which still finds the old terms.
- **Improved:** “What to do and when” shows the monthly transfer as a row of its own and every transfer, deposit and maturity with from, to and its dates; the amount is always on the far right.
- **Improved:** Strategies and rate scenarios are in one comparison and show how many months they gain or lose against the benchmark.
- **Improved:** The deposit ladder gives every deposit a labelled row of its own, and the waterfall uses colours that can be told apart with red-green colour blindness.
- **Improved:** The wizard, the step-by-step view and the handbook share the header and the grid of the analysis, and nothing moves when paging through them. The methodology is now in the handbook, the consistency check at the end of the inputs.
- **Improved:** After a change to the inputs the old result loses its colour but stays readable, and nothing moves.

## 1.9 · Orders and overnight interest by the day

*21 December 2026*

- **Fixed:** Order date, at every safety lead: the optimiser could pay for new deposits with money that was not yet on the account on their order date. In the example “Retirement with rental income”, deposits of 19.600 € for January 2030 were to be ordered on 27.12.2029 with 13.102,20 € on the account; a one-off payment dated 15.01.2030 was to cover the rest. Now a month’s new deposits cost at most the money that is on the account at the end of their order date, counted by the day. The optimiser searches as before and checks its plan day by day. If the plan breaks the rule, it trims the plan and searches a second time, now with the rule in the model; the result is never worse than the trimmed plan. Such plans take about twice as long to calculate. Among the examples this affects only the retirement example from a safety lead of 1 month: it lasts as long as before, with 86 new deposits instead of 91.
- **Fixed:** Overnight interest by the day: in every month the optimiser paid interest on the balance at the end of the month before, including money that leaves on the 1st as need or on the first business day into a deposit. Now every day counts with the money that is on the account at its end; interest is credited on the last day of the month, or in the months of the credit schedule that is set. The overnight interest shown falls as a result, in the Demo Scenario up to March 2031 from 589,82 € to 510,05 €. Where the last month was reached only with the interest that was counted too high, the plan ends a month earlier: the Demo Scenario lasts 51 months instead of 52, the “Rate trap” 32 instead of 33. Month ends that the plan shows as secured are now secured by the day as well. FIFORev calculates as before.
- **New:** Pinned tranches that are not covered on their order date: the optimiser never refuses a tranche pinned by hand. If its money is not on the account at the end of its order date, the plan keeps it, places nothing else in that month and, with its earlier deposits, leaves no less there than there would be with the pinned tranches alone. The box “Note on this plan” above the key figures gives the month, the order date and the shortfall and says what helps; the list “What to do and when” shows the shortfall on its order date.
- **Improved:** What to do and when: after a group’s deposits the list now gives the balance at the end of the order date. The row “From income” is gone, because no plan of the optimiser pays for deposits from income that arrives only after the order date.
- **New:** Step by step: the step “Second search” explains why the search ran a second time: how far the first plan reached, in which months it ordered too early, what the trimmed plan looks like and whether the result comes from the second search or is the trimmed plan. The step “Check the start” shows whether the model confirms the month the money reaches without new deposits.
- **New:** Excel file: the new sheet “Days” keeps the account day by day, from the start date to the end of the horizon, with each day’s overnight interest. The sheet “Liquidity” gives, per month, the order date and the value date, the money at the end of the order date, that month’s deposits and pinned tranches and what is not covered on the order date. All of it is formulas, and the self-test compares them with the simulation. The file is about four times as large as before.
- **Improved:** Search without a time limit: it starts from the finished usual plan, including a second search where one is needed, and shows or keeps nothing that falls behind it. Its first plan therefore appears only when the usual calculation is complete.
- **Improved:** The handbook and the methodology describe both rules: in the handbook the sections on the note on a plan and on the days within a month, a question on why a plan lasts less long than in version 1.8, and in the theory the interest by the day, the order date, pinned tranches and “Check, trim, search again”. The glossary explains the order date.
- **Fixed:** Deposits with very many processing days after maturity (about 20 or more): their money could be counted as available a month too early. It now counts in the month in which it reaches the current account.

## 1.8 · Transfers, order date and whole euros

*21 December 2026*

- **New:** What to do and when: for a plan of the optimiser, every new deposit is now preceded by where its money comes from. For each order date the list first gives the payouts that reach the current account by then, with their way through the reference banks and the day they arrive; then, for each bank, one transfer from the current account or overnight money, followed by the deposits at that bank; and last what stays liquid until the next order. When a month’s deposits cost more than was liquid before them, a row “From income” says how much of them the plan pays from that month’s income. The column “Dates” gives the days of each row, and the row types and their colours are the same as for FIFORev. The plans themselves do not change.
- **New:** FIFORev can round new deposits up to whole euros: the setting “FIFORev deposit amounts” under “Optimisation and baseline”, shown as soon as FIFORev takes part. The few cents above mature with the deposit, interest included, and stay in the account; equal deposits at the same bank can then be combined more often. How many deposits are whole euros is listed in the notes from FIFORev. Without the setting FIFORev plans to the cent as before, and for the optimiser it changes nothing.
- **Fixed:** Safety lead of 0 months: the optimiser could pay for new deposits with money that only arrives later in the same month, for instance with a maturity on 20 January for a deposit to be ordered on 29 December. Now it pays a month’s new deposits from the liquidity at the end of the month before, as far as it lies above the buffer, and those of the first month from the balance on the start date and the payouts received by the first order date. What arrives during a month counts at its end and can cover that month’s need. Pinned tranches stay as entered; in the first month they reduce what the optimiser may add there. Plans with a lead of 0 months can change as a result: early deposits become smaller or move a month back, and T\* can come a month earlier. Plans with a lead of 1 or 3 months stay as they are.
- **Fixed:** FIFORev with a reference bank: when a deposit you hold matured, its money travelled through the reference bank to the current account and shortly afterwards back the same way into new deposits. Now it stays at its bank’s reference bank and is moved on only when it is needed: to the current account, or straight into a new deposit. This changes FIFORev plans in which a deposit you hold sits at a bank with a reference bank; all other plans stay as they are.
- **Fixed:** The dialog during a run grew wider than its box while both methods were compared and on narrow screens: the running time and the progress bar stuck out on the right, and a sideways scroll bar cut off the left edge when used. The content now stays inside the box, and the heading of a comparison is the shorter “Comparing both methods …”.

## 1.7 · Two calculation methods

*17 December 2026*

- **New:** A second calculation method: next to the optimiser there is FIFORev, a method by a second author, as an experimental alternative. The selector “Method” in the toolbar decides what “Optimise” calculates with. FIFORev plans by the day and by account with fixed rules: it works backwards from each withdrawal, covers it with the deposit that matures just in time, and then books the whole plan day by day to the cent. The action list then gives dated instructions between named accounts: placement, maturity, transfer, withdrawal, top-up and closure. The optimiser remains the default.
- **New:** Compare both methods: “Compare both (experimental)” calculates the same plan with both, one after the other or at the same time. Afterwards “Result shown” switches between the plans without recalculating, and “Details & comparison” puts them side by side: months secured, interest credited up to the last month both cover, number of new deposits and calculation time. One rule applies to both: a month is secured when every payment was made and the liquidity at month end reaches at least the buffer. FIFORev’s own count, which does not require the buffer, has a row of its own. In the Demo Scenario the optimiser reaches 52 months, FIFORev 51 (own count 53).
- **New:** Notes and refusals from FIFORev in plain words: when a plan from FIFORev carries a note, for instance because the home bank holds more than its limit for a time, the status reads “verified, with notes”, and a box above the key figures names the bank, the amount, the limit and the period. FIFORev cannot calculate plans with tax, pinned tranches, a maximum number of new deposits, the search without a time limit or an overridden minimum liquidity; a box then names each reason, and in a comparison the optimiser’s result appears alone. Step by step and both spreadsheets are available for the optimiser’s plans only.
- **New:** Processing days now count: the “processing days after maturity” of a deposit or a product used to be stored but not calculated. Now a deposit’s money is available only after these days and its bank’s transfer days. The optimiser works in whole months: money that arrives in the following month counts there; interest still runs only to the maturity, and the deposit counts towards its bank’s limit until then. Example: due on 29 April with 3 processing days, available on 4 May. Plans in which such a delay crosses the end of a month can change as a result; all other plans stay as they are. For the plans concerned the Excel file is not available for now.
- **New:** New inputs, all optional: the “Current-account bank” next to the balance; for overnight money the group “Overnight money: access and interest credit” with the access day, the next interest credit, the credit frequency and a notice period; per bank under “Transfer route and protection group (optional)” a reference bank, incoming and outgoing days, the way days are counted and a protection group with a shared limit; per existing deposit under “Contract and payout (optional)” the contract opening, the interest convention, the final payout and processing days. In addition there is the interest convention “compounding, quarterly”. While the credit frequency reads “Not set”, the optimiser credits interest monthly as before.
- **New:** The result as a file: “Export / import” → “Export result (JSON)” saves the calculated result, of both methods after a comparison. Like the plan file, it contains every amount of the plan.
- **Improved:** Entries that cannot be calculated with are refused at the field with a reason; the previous value stays. This covers days outside 0 to 365 or with decimals and a contract opening that is not before the maturity or lies after the start date. The list of reference banks offers only banks through which the money would not travel back in a circle. A product’s processing days used to be rounded without notice.
- **Improved:** Scenario comparison: when rows are missing, for instance after a cancelled run, “Calculate the missing scenarios” calculates only those. With the optimiser alone the scenarios are compared automatically as before; when FIFORev takes part, only if “Compare rate scenarios” is ticked, because each scenario is then another run per method.
- **Improved:** Files: the holdings file now also carries the current-account bank and the new details on overnight money and deposits, the bank file the new details per bank. Files with invalid days, dates or groups are refused, a complete plan included; the reason names the record and the field. This also applies to processing days from an older file that are not a whole number from 0 to 365: until now they were stored but not calculated. Saved inputs with such values are set aside unchanged when the app starts, with the reason given.
- **Improved:** Toolbar: above the analysis the subtitle is dropped, and from tablet width “Export / import” is an icon with its label on hover, so that the “Method” selector fits on the same row. While both methods are compared, the title makes room as well from tablet width. On a phone “Method” has a row of its own.
- **Improved:** When the inputs cannot be calculated, the run ends with a message in plain words that gives the reason and, where possible, names the record. An earlier result stays, and once the input is corrected “Optimise” calculates as usual.
- **Fixed:** After a change of language the status read “Verified” even when the result was out of date. It now stays on “Result out of date”.
- **Fixed:** Cash-flow waterfall on a phone: a bar’s value could cover its label. Where there is no room on the left, the value now stands on the right.
- **Fixed:** In the English version the dialog during a run wrote its seconds with a decimal point (“3.9 s”). Numbers are now written the German way everywhere.

## 1.6 · Banks and products

*9 December 2026*

- **New:** Banks and products are separate: a bank is entered once, with its name and, if wanted, a limit of its own. Its products sit below it, each with its own name, term and rate. A bank can have several products; banks and products can be duplicated and removed, and a product can be moved to another bank. The same editor is in the wizard (chapter 4, “Banks & products”) and in the inputs. Existing holdings and the overnight account choose their bank from a list.
- **New:** Deposits are named by bank and product (“Bank B · Plus”): in the ladder, the actions, the selector for pinned tranches, both spreadsheets and the downloaded HTML file. Without a product name the bank stands alone.
- **New:** Limit per bank: the former limit is now the fallback for every bank without a limit of its own. A bank’s own limit takes precedence, whether higher or lower. An empty field means “no limit”. A 0 is now a real limit at which no new deposit is possible; until now it switched the limit off. Plans from earlier versions keep their meaning. The naive comparison plan ignores limits, and the results say so whenever limits apply.
- **New:** Export / import: besides the complete plan there are two partial files. The bank file holds banks and products (all banks or one) without balances and is imported as “update / add” or “replace all”. The holdings file holds balances, overnight money and existing deposits. An import that would leave a holding or a pinned tranche without its bank or product is refused and changes nothing. The menu is also on the blank start and in the wizard; the wizard’s JSON chapter is gone.
- **New:** Demo Scenario: the example to load is now a made-up case with five banks, nine named products, three existing deposits, limits of their own and a fallback limit. The former example G can no longer be loaded; the self-test still calculates with it.
- **Improved:** Imports say what they do: a refused file gives the reason in German or English and names the bank and the product. Every import that replaces or overwrites something asks first and says what is affected, including a complete plan over an existing plan.
- **Improved:** Rates file of earlier versions: the menu entry “Rates as JSON” is gone. Such a file can still be read, through “Import banks”. The file’s overnight rate is not taken over, and pinned tranches are never removed silently.
- **Fixed:** A Deposit Planner file of version 2 was reported as “applied” and replaced the plan with an empty one. It is now refused with a note on the version; version 1 is read as before.
- **Fixed:** A saved plan that the app cannot read is no longer overwritten: it is set aside, and the start screen says so and offers to save it as a file.
- **Fixed:** With the limit per bank switched on, the optimisation stopped when a bank had a name such as “constructor”.

## 1.5 · Few deposits and a search without a time limit

*24 November 2026*

- **New:** Limit on new deposits: under Inputs → “Optimisation and baseline” the number of new deposits can be limited to any whole number. The optimiser then looks for the plan with at most that many deposits that lasts longest, and the “Liquidity secured until” tile names what the simplicity costs. Pinned tranches count. In example G four deposits instead of 23 reach the same last month.
- **New:** Search on without a time limit: if wanted, the optimiser keeps searching after the usual plan, in rounds with ever larger budgets, until no better plan is possible. The dialog shows the round, the search nodes and the best plan so far; “Stop and keep this plan” ends the search and keeps it.
- **Improved:** Step by step, the self-test, the methodology and the handbook know both settings. The inputs group “Solver and baseline” is now called “Optimisation and baseline”.

## 1.4.2 · Handbook: gap above the search closed

*24 November 2026*

- **Fixed:** Handbook: a hairline gap remained between the title and the search, and the chapter’s text showed through it while scrolling. The title and the search now meet without a gap.

## 1.4.1 · Interest: what the figure includes

*22 November 2026*

- **Improved:** Tile “Interest until T\*”: below the total it now says how much of it comes from deposits. The rest is interest on overnight money.
- **Improved:** Ladder spreadsheet: a line at the top says that the workbook holds fixed-term deposits only and leaves out the interest on overnight money. The list of tranches therefore starts one row lower.

## 1.4 · The ladder spreadsheet styled as a financial model

*22 November 2026*

- **Improved:** Ladder spreadsheet: styled like a classic financial model. Dark blue bands for titles and column heads, blue bars for the sections, light blue for the first row of each tranche and the total, pale yellow for the inputs. Lines stand above subtotals and totals, and dividers beside the “Total” column. In the monthly schedule T\* is now marked amber, a maturity after the end of the plan light orange. Values and formulas are unchanged.
- **Fixed:** Handbook: on a laptop or tablet the title and the search stay in place while scrolling instead of sliding up.

## 1.3 · Handbook and the ladder as a spreadsheet

*22 November 2026*

- **New:** Handbook: explains Liquiplan from the first steps to the theory, with a chapter menu, search, frequently asked questions and a glossary. The theory chapters show the model in formulas and a chart in which the simplex method walks from corner to corner to the optimum. It opens from “Handbook” in the toolbar or from a link (#handbuch).
- **New:** What’s new: this list of changes inside the app, and the version number at the foot of the page.
- **New:** Download in “Building blocks of the deposit ladder”: the ladder as a spreadsheet for Excel and Google Sheets. A list of all deposits, and every tranche month by month and per calendar year with opening balance, placement, capitalised interest, repayment and closing balance, with totals, the view of the liquid accounts and check rows. The self-test checks the spreadsheet against the simulation.
- **Improved:** Glossary: more terms explained. The underlined terms and the handbook share one glossary.
- **Fixed:** Underlined terms now show their explanation when tapped on a phone or tablet as well.
- **Fixed:** On narrow phones the page is no longer wider than the screen in Safari.

## 1.2 · Step by step

*21 November 2026*

- **New:** Step by step: a page of its own shows the optimiser’s decisions one at a time, with question, answer, the plan at that point and the model behind it. Reached from the toolbar, the “Liquidity secured until” tile and the “Methodology” section.

## 1.1 · The same plan on every device

*19 November 2026*

- **Fixed:** The same inputs give the same plan on every device; a slow device only takes longer.
- **Fixed:** Number fields accept a decimal comma or point, whatever language the browser is set to. Text that is not a number is flagged instead of being stored as 0.
- **Improved:** The “Liquidity secured until” tile says when no integer plan was found within the search budget or the fallback solver did the work.

## 1.0 · First release

*14 November 2026*

- **New:** Optimiser for the deposit ladder: as many covered months as possible first, then as much wealth, then shorter terms; an independent simulator checks every plan.
- **New:** Results from the key figures to the monthly grid, a six-chapter wizard, three examples, rate scenarios, export as HTML, Excel and JSON, German and English, light and dark appearance.
- **Improved:** The app starts without data and only calculates when “Optimise” is pressed.
