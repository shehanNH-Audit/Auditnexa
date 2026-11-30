import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "AuditNexa — Portfolio" },
      {
        name: "description",
        content: "Sign in to the Group Internal Audit portfolio workspace.",
      },
      { property: "og:title", content: "AuditNexa — Portfolio" },
      {
        property: "og:description",
        content: "Sign in to the Group Internal Audit portfolio workspace.",
      },
    ],
  }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    throw redirect({ to: data.user ? "/dashboard" : "/auth" });
  },
  component: () => null,
});

