export const OWNERSHIP_RULE = "Publishing does not make a report yours: an admin assigns it to the member who wrote it.";

export const MY_REPORTS_EMPTY_DESCRIPTION = "An admin connects your published report to your account so you can edit it.";

export function publishedNotice(title: string, suggestedOwner: string | null): string {
  const published = `Published "${title}" to the public trip reports.`;
  return suggestedOwner
    ? `${published} The contact email matches the member ${suggestedOwner}. ${OWNERSHIP_RULE}`
    : published;
}

export function assignedNotice(slug: string, ownerEmail: string): string {
  return `/reports/${slug} now belongs to ${ownerEmail}, who can edit it from My reports.`;
}
