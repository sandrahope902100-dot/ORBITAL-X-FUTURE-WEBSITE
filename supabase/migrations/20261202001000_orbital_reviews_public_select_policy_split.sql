-- Keep public review reads independent from the founder-only authorization function.
drop policy if exists "Readers see approved reviews and founder sees all" on public.orbital_book_reviews;
create policy "Public may read approved reader reviews"
on public.orbital_book_reviews for select to anon
using (status = 'approved');
create policy "Authenticated readers and founder may read reviews"
on public.orbital_book_reviews for select to authenticated
using (status = 'approved' or (select public.is_orbital_founder()));
