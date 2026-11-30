import { createContext, useContext, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { bootstrapSession } from "@/lib/app.functions";
import { supabase } from "@/integrations/supabase/client";

export type SessionProfile = {
  id: string;
  email: string;
  fullName: string;
  isAdmin: boolean;
};

type SessionValue = {
  profile: SessionProfile;
  companyIds: string[];
};

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const bootstrap = useServerFn(bootstrapSession);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isPending, error } = useQuery({
    queryKey: ["session"],
    queryFn: () => bootstrap({ data: undefined }),
    staleTime: 60_000,
    retry: 1,
  });

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading Audit Command…
      </div>
    );
  }

  if (data?.status === "password_expired") {
    return <div className="flex min-h-screen items-center justify-center"><div className="data-panel max-w-md p-8 text-center"><h1 className="font-semibold">Password renewal required</h1><p className="my-4 text-sm">Your 60-day password period has expired. Change your password to continue.</p><button className="rounded bg-primary px-4 py-2 text-primary-foreground" onClick={() => navigate({ to: "/auth", search: { mode: "change" } as never })}>Change password</button></div></div>;
  }
  if (error || !data || data.status !== "active") {
    const message =
      data?.status === "revoked"
        ? "Your access has been revoked. Contact the Group Internal Audit administrator."
        : data?.status === "not_invited"
          ? "This email address has not been invited to Audit Command."
          : "We could not verify your access.";
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="data-panel max-w-md p-8 text-center">
          <h1 className="text-lg font-semibold">Access unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">{message}</p>
          <button
            className="mt-6 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            onClick={async () => {
              await queryClient.cancelQueries();
              queryClient.clear();
              await supabase.auth.signOut();
              navigate({ to: "/auth", replace: true });
            }}
          >
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <SessionContext.Provider value={{ profile: data.profile, companyIds: data.companyIds }}>
      {children}
    </SessionContext.Provider>
  );
}

