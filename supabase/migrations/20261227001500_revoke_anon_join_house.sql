-- Revoke anon execute privilege on join_or_create_house RPC
revoke execute on function public.join_or_create_house(text) from anon;
revoke execute on function public.join_or_create_house(text) from public;
grant execute on function public.join_or_create_house(text) to authenticated;
