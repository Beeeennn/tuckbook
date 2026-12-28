-- Optional installation step for the hosted database, after the photo-access deploy.
-- Enable pg_cron and pg_net first. Set both Vault entries as described in KEEPSAKES.md.
-- No secret values are stored in the job text.
do $$
begin
  if not exists(select from vault.decrypted_secrets where name='snapestry_photo_access_url'
    and decrypted_secret ~ '^https://[a-z0-9-]+[.]supabase[.]co/functions/v1/photo-access$')
    or not exists(select from vault.decrypted_secrets where name='snapestry_media_cleanup'
    and length(decrypted_secret)>=32)
    then raise exception 'Check the two Snapestry Vault entries first'; end if;
end;
$$;

select cron.schedule('snapestry-media-cleanup','*/5 * * * *',$job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='snapestry_photo_access_url'),
    headers := jsonb_build_object('Content-Type','application/json','x-cleanup-token',
      (select decrypted_secret from vault.decrypted_secrets where name='snapestry_media_cleanup')),
    body := '{"action":"cleanup"}'::jsonb,
    timeout_milliseconds := 30000
  )
  where exists(select 1 from snapestry_private.media_cleanup where not snapestry_private.media_used(object_key));
$job$);
