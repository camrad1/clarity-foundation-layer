import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { emailLinkDestination } from "@/lib/auth/entry-routing";

/** Shared by the homepage and sign-in to preserve existing auth entry behavior. */
export function useAuthEntryRouting() {
  const navigate = useNavigate();
  useEffect(() => {
    const destination = emailLinkDestination(window.location.search, window.location.hash);
    if (destination) {
      window.location.replace(destination);
      return;
    }
    try {
      if (sessionStorage.getItem("clarity:no-access")) {
        sessionStorage.removeItem("clarity:no-access");
        toast.error("Your account doesn't have active access to ClarityIQ. Contact your administrator.");
        return;
      }
    } catch {
      /* ignore */
    }
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/overview" });
    });
  }, [navigate]);
}