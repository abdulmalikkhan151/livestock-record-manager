# Editor Access Update — Step by Step

Yeh update website mein 3 roles banata hai:

| Role | Kya kar sakta hai |
| --- | --- |
| Owner | Har cheez; Editor banana ya hatana bhi |
| Editor | Animals add/edit, weight/health/expense/sale history, reports/backup aur Staff manage |
| Staff | Sirf records dekh aur search kar sakta hai |

Editor kisi doosray Editor ko invite, promote, disable ya restore nahi kar sakta. Ownership bhi change nahi kar sakta.

## 1. Supabase update karein

1. Project folder mein `supabase/migrations/0003_add_editor_role.sql` open karein.
2. Is file ka sara SQL copy karein.
3. Supabase website par apna project open karein.
4. Left menu se **SQL Editor** open karein.
5. **New query** par click karein aur copied SQL paste karein.
6. **Run** par click karein.
7. `Success. No rows returned` aaye to database update complete hai.

Is step se purana animal data ya Staff accounts delete nahi honge.

## 2. Website code live karein

1. Updated project files ko apne GitHub repository ke `main` branch par upload/push karein.
2. Vercel connected hai to deployment automatic start ho jayegi.
3. Vercel mein deployment **Ready** hone ka wait karein.
4. Website refresh karein. Zaroorat ho to `Ctrl + F5` dabayein.

## 3. Naya Editor invite karein

1. Website par **Owner** account se login karein.
2. **Team access** open karein.
3. Naam aur email likhein.
4. **Access level** mein `Editor — add & edit` select karein.
5. **Create invitation** par click karein.
6. Link copy karke WhatsApp par bhej dein.
7. Woh shakhs link open karke apna password banaye aur login kare.

## 4. Existing Staff ko Editor banayein

1. Owner **Team access** open kare.
2. Staff member ke saamne **Make editor** par click kare.
3. Us account ko foran Editor permissions mil jayengi.
4. Dobara Staff banana ho to **Make staff** par click karein.

## 5. Final test

Editor se login karke check karein:

- **Add animal** button nazar aaye.
- Animal profile mein **Edit animal** nazar aaye.
- Weight, health, expense aur sale entries add hon.
- Reports aur farm backup download ho.
- Editor Staff invite/disable kar sake.
- Editor kisi Editor ya Owner ka access change na kar sake.

Staff se login karke check karein ke add/edit buttons nazar nahi aate.
