# Splitwise ✨

A production-quality MVP expense splitting web application featuring a premium, responsive glassmorphism user interface. Built with **React**, **Vite**, **TypeScript**, and **Tailwind CSS**, fully integrated with **Supabase** for Authentication, PostgreSQL Database (Row Level Security), and File Storage.

---

## Features

- 🔒 **Supabase Auth**: Clean email/password sign-up, sign-in, and sign-out routes.
- 👤 **Automated Split Profiles**: Automatically triggers public profile rows on auth signup, generating a unique alphanumeric Split ID (e.g., `GS-8F2KQ1`).
- 👥 **Group Ledgers**: Create groups and easily add other splitters by entering their unique Split ID.
- 💵 **Expense Splitting**: Add expense items (description, cost, paid by) and split them equally among selected group members.
- 📎 **Receipt Uploads**: Optional receipt document/image uploads stored securely in Supabase Storage with group-member isolated bucket policies.
- 📊 **Greedy Debt Simplification**: Client-side pairwise balance calculations and a simplified debt settlement matchmaker (e.g., *“A owes B $50”* rather than multiple split fractions).
- 💳 **Settle Up ledger**: Directly click simplified debts to pre-fill settlement logs and record transactions in the `settlements` database.

---

## Tech Stack

- **Frontend**: React 18, Vite 5, TypeScript, Tailwind CSS, React Router DOM 6
- **Backend/Backend-as-a-Service**: Supabase (Auth, Postgres DB, Storage)
- **Icons**: Lucide React

---

## Project Setup

### 1. Configure Local Codebase
Install the dependencies and configure environment parameters:

```bash
# Install dependencies
npm install

# Create environment variable file
cp .env.example .env
```

Open `.env` and fill in your Supabase project parameters:
```env
VITE_SUPABASE_URL=your-supabase-project-url
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

### 2. Configure Supabase Database
In your Supabase Project Dashboard, go to **SQL Editor**, create a new query, and paste the contents of [supabase/schema.sql](file:///Users/pushpalathakondaveeti/.gemini/antigravity/scratch/glasssplit/supabase/schema.sql).

This SQL script sets up:
1. All database tables (`profiles`, `groups`, `group_members`, `expenses`, `expense_splits`, `settlements`).
2. Performance indexes for foreign keys.
3. An automated PL/pgSQL trigger function that runs on `auth.users` insertion to populate public profiles and generate a unique alphanumeric Split ID prefixed with `GS-`.
4. Row Level Security (RLS) policies on all tables, ensuring users can only read/write data in groups they are active members of.

> [!NOTE]
> For easy local testing, we recommend turning off **Confirm email** under **Authentication -> Providers -> Email** in the Supabase dashboard. Otherwise, you will need to confirm your email address before you can log in.

### 3. Configure Supabase Storage
1. Go to the **Storage** section in your Supabase Dashboard.
2. Create a new bucket named **`receipts`**.
3. Set the bucket privacy to **Private** (we will enforce security through RLS).
4. Under **Policies**, add policies for the `receipts` bucket:
   - **Allowed operations (SELECT)**:
     ```sql
     (bucket_id = 'receipts'::text) AND ((storage.foldername(name))[1] IN ( SELECT (group_members.group_id)::text FROM public.group_members WHERE (group_members.user_id = auth.uid())))
     ```
   - **Allowed operations (INSERT)**:
     ```sql
     (bucket_id = 'receipts'::text) AND ((storage.foldername(name))[1] IN ( SELECT (group_members.group_id)::text FROM public.group_members WHERE (group_members.user_id = auth.uid())))
     ```
   - **Allowed operations (DELETE)**:
     ```sql
     (bucket_id = 'receipts'::text) AND ((storage.foldername(name))[1] IN ( SELECT (group_members.group_id)::text FROM public.group_members WHERE (group_members.user_id = auth.uid())))
     ```

---

## Running the App

Start the development server:

```bash
npm run dev
```

---

## Testing Checklist

Verify the application features by running through the following checklist:

### 1. Signup, Trigger Profile & Login
- [ ] Visit `/signup` and create user **Splitter A** (e.g. `splitterA@example.com`, name: `Alice`).
- [ ] Log out and create user **Splitter B** (e.g. `splitterB@example.com`, name: `Bob`).
- [ ] In the Supabase database table `public.profiles`, check that both users were successfully created with unique `GS-XXXXXX` Split IDs.
- [ ] Log in as **Alice**.

### 2. Group Creation
- [ ] On the dashboard, click **Create Group** and name it `Roommates`.
- [ ] Click the group card to open the group ledger.
- [ ] Verify **Alice** is listed as a group member automatically.

### 3. Add Member by Split ID
- [ ] Log in as **Bob** (or check database) to obtain Bob's `GS-XXXXXX` Split ID.
- [ ] Log in as **Alice** and open the `Roommates` group ledger.
- [ ] In the sidebar under **Members**, paste Bob's Split ID and click the add button.
- [ ] Verify Bob appears in the members list.

### 4. Splitting Expenses
- [ ] In the group detail screen, click **Add Expense**.
- [ ] Input description `Dinner`, amount `$90.00`.
- [ ] Leave "Paid By" as Alice, and keep both Alice and Bob selected. Click **Add Expense**.
- [ ] Verify:
  - The expense appears in the ledger list.
  - Under **Balances**, Bob is shown to owe `$45.00` and Alice is shown to be owed `$45.00` (equal split).
  - Under **Suggested Settlements**, Bob is suggested to pay Alice `$45.00`.
- [ ] Add another expense: `Electric Bill`, amount `$100.00`, paid by **Bob**, split equally.
- [ ] Verify that balances recalculate client-side (Net: Bob owes Alice `$45 - $50 = -$5`, meaning Bob is owed `$5` by Alice).

### 5. Upload Receipts
- [ ] Add an expense `Coffee`, amount `$12.00`, paid by Alice, select a test receipt image/PDF, and submit.
- [ ] Once added, click the receipt icon next to the Coffee expense.
- [ ] Verify a new tab opens displaying the receipt via a secure signed URL.

### 6. Settle Up
- [ ] Click **Settle Debt** on the suggested settlement card.
- [ ] Verify the modal opens pre-filled with Alice paying Bob `$5.00`.
- [ ] Click **Settle Up** to record the payment.
- [ ] Verify that both Alice and Bob's balances return to **settled** or `$0.00` in the panel, and the transaction is logged under the **Settlements** tab.
URL:
aesthetic-kheer-482914.netlify.app
