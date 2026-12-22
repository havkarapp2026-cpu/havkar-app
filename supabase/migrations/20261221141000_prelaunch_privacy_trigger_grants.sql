-- Trigger helpers must not be callable as public RPC endpoints.
REVOKE ALL ON FUNCTION public.havkar_privacy_request_track() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.havkar_privacy_request_event() FROM PUBLIC, anon, authenticated;
