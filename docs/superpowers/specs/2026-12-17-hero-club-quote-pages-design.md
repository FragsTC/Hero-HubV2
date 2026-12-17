# Personalized Hero Club quote pages: design

Date: 2026-12-17. Status: waiting for Tim's OK. Nothing built yet.

## Why
When a customer is interested in Hero Club, Tim sends them one link to their own page. It shows Bronze, Silver and Gold priced for their home. They pick a plan and submit, and it lands in New leads on Tim's board. The goal is to stop retyping tier breakdowns in texts and emails. First customer: Todd Kmiec.

## Approaches considered
1. One static page per customer, built from a template. Fast to build, but customer details would end up in a public GitHub repo and on a public page. Rejected because of that.
2. Prices carried in the link. Anyone could edit their own price. Rejected.
3. **Picked by Tim:** a "make a page" step in Hero HQ. The quote is saved privately in the Hero HQ database, and the customer's page loads it using a random link code.

## How it works
**In Hero HQ (Hero Club page, under the Custom Plan Calculator):** a "Send as a personal page" card.
- Fields: customer name (required), then optional phone, email, street, city, state, ZIP, and a short note to the customer.
- Uses the four per-visit prices already in the calculator. (Small and medium homes can use the standard prices. See open question 2.)
- "Create link" saves the quote and shows the link with Copy and Text buttons, for example heroclub-membership.netlify.app/q/7KQ2M9XRTD.
- There's a list of sent quotes showing name, date, opened yes or no, submitted yes or no, plus Copy link and Turn off.

**Customer page (Hero Club site):** the same look and flow as the signup page, minus the home size step.
- "Todd, here are your Hero Club options." Three plans with his monthly price, down payment and year total.
- Add-ons, then details. Anything Tim entered is already filled in, and Todd can change it.
- Send goes to the existing `hero-club-lead` form. The board item reads "Hero Club: Silver, Todd Kmiec (personal quote 7KQ2M9XRTD)", and the price and quote code are in the details.
- If a link is turned off, expired or wrong, the page says "This link is no longer active" and shows the phone number.

## Data and safety
- New table `hub_hc_quotes`: code, name, contact fields, the four per-visit prices, a snapshot of the plan prices, created_by, created_at, expires_at, opened_at, submitted_at, active.
- Only signed-in managers can create, list or turn off quotes (row-level security plus RPCs).
- The public page calls one function, `hero_club_quote_get(code)`. It returns only that one quote, only while it's active and not expired, and it marks the quote as opened. There's no way to list quotes from outside.
- The code is 10 random characters (about 50 bits), so it can't be guessed. The page is hidden from Google.
- Nothing about customers goes into GitHub.
- Honest limit: anyone Todd forwards the link to can see what's prefilled until it expires or Tim turns it off.

## Pricing rules
- Year total = per-visit prices × visits per tier (Bronze 2/1/0/1, Silver 3/2/1/1, Gold 4/4/2/2 for gutters/exterior/interior/wash). There's no plan discount. 5/10/15% applies to add-ons only.
- Monthly = (total − 10% down) ÷ 12, rounded. **Proposed:** the down payment absorbs the rounding, so down + 12 × monthly equals the year total exactly (Todd: Bronze 152/114, Silver 250/190, Gold 454/338).
- The prices are saved with the quote, so later edits in Hero HQ won't change a link that's already been sent.

## Rollout
- The migration file goes up for review first. It's applied to the live database only after Tim says so.
- Changes go in two PRs: Hero HQ (maker card, migration, tests) and the Hero Club site (/q/ page and redirect). Each gets a preview to test before merging.

## Open questions for Tim
1. How long should a link stay active? Proposed: 30 days, and Tim can turn it off sooner.
2. Should the maker also work for normal-size homes, using the standard prices? Proposed: yes.
3. Is the down payment rounding fix OK?
