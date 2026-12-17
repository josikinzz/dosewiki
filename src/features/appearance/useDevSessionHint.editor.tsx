"use client";

import { useContext } from "react";

import { SessionContext } from "next-auth/react";

import { canAccessDev } from "@/lib/auth/roles";

export function useDevSessionHint(): boolean {
  const session = useContext(SessionContext);
  return session?.status === "authenticated" && canAccessDev(session.data?.user?.role);
}

export default useDevSessionHint;
