export const permissions = [
  "window:control:self",
  "storage:app:read",
  "storage:app:write",
  "fs:documents:read",
  "fs:documents:write",
  "dialogs:open-file",
  "dialogs:save-file",
  "clipboard:write",
  "notifications:create",
  "shell:launch"
] as const;

export type Permission = (typeof permissions)[number];

export function hasPermission(grants: readonly Permission[], permission: Permission): boolean {
  return grants.includes(permission);
}
