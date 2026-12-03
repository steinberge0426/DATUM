"use client";

/**
 * Role picker on the admin Accounts list: Member or Coach. Saves as soon as it changes and
 * puts the previous choice back if the server refuses. Admin accounts never get this control.
 */
import { useState } from "react";
import { Select } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { setAccountRoleAction } from "@/app/(app)/admin/accounts/actions";
import { useRunner } from "./ui";

type Role = "user" | "coach";
const LABEL: Record<Role, string> = { user: "Member", coach: "Coach" };

export function RoleSelect({ accountId, name, role, className }: { accountId: string; name: string; role: Role; className?: string }) {
  const { run, pending } = useRunner();
  const [value, setValue] = useState<Role>(role);

  function change(next: Role) {
    const previous = value;
    setValue(next);
    void run(() => setAccountRoleAction(accountId, next), {
      success: `${name} is now a ${LABEL[next].toLowerCase()}.`,
      errorTitle: "Role not changed",
    }).then((result) => {
      if (!result?.ok) setValue(previous);
    });
  }

  return (
    <Select
      aria-label={`Role for ${name}`}
      value={value}
      disabled={pending}
      onChange={(e) => change(e.target.value as Role)}
      className={cn("h-9 w-[7.5rem] pl-3 text-[13px] max-lg:h-11", className)}
    >
      <option value="user">Member</option>
      <option value="coach">Coach</option>
    </Select>
  );
}
