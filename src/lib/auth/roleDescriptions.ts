import type { AppRole } from "./roles";

export type RoleDescription = {
  role: AppRole;
  summary: string;
  can: readonly string[];
  cannot: readonly string[];
};

export const ROLE_DESCRIPTIONS: Record<AppRole, RoleDescription> = {
  admin: {
    role: "admin",
    summary: "Runs the site. Publishes directly and decides what everyone else's changes become.",
    can: [
      "Publish any change straight to production, no review.",
      "Approve other editors' proposals, reject submissions, and revert eligible published changes.",
      "Mint invites, change roles, ban accounts, issue password resets.",
      "Edit banners, molecules, replications, and anyone's profile, playlists, or reports.",
      "See every prior version of a profile, playlist, or report.",
    ],
    cannot: ["Demote or ban themselves.", "Approve their own proposals."],
  },
  editor_translator: {
    role: "editor_translator",
    summary: "Has both Editor and Translator permissions, with translation work limited to the languages an admin has approved.",
    can: [
      "Draft article and site-copy changes for admin review.",
      "Work in the Glossary, the translation workbench, for approved languages: edit and approve glossary terms, interface text, article paragraphs, and the style guide, including their own edits.",
      "Edit their own profile, playlists, and trip reports.",
    ],
    cannot: ["Publish article proposals directly.", "Manage members.", "Translate a language an admin has not approved.", "Start or queue machine translation runs."],
  },
  editor: {
    role: "editor",
    summary:
      "Drafts article and site-copy changes for admin review. Submitting a proposal does not publish it.",
    can: [
      "Open the article, tag, index layout, copy, and About editors and draft changes in them.",
      "Track their own submissions, read review feedback, comment, and submit revisions.",
      "Edit their own profile, playlists, and trip reports.",
    ],
    cannot: [
      "Publish article or site-copy proposals directly.",
      "Approve a proposal, including their own.",
      "Delete anything outright. Removing a playlist they own hides it everywhere, and the server keeps an archived copy.",
      "See the member list or mint invites.",
      "Open the global change review queue or read another editor's submissions.",
      "Use the Glossary (the translation workbench) without a separately assigned Translator role and approved languages.",
    ],
  },
  translator: {
    role: "translator",
    summary: "Reviews how the site reads in a language, in the Glossary. Translates the taxonomy, never changes it.",
    can: [
      "Start in the Glossary's Inbox, which lists what needs a person in their languages.",
      "Accept, edit then accept, or decline proofreaders' suggestions for their languages, in Proofreading.",
      "Edit and approve glossary terms, interface text, article paragraphs, translator's notes, and the style guide, including their own edits, only in languages an admin has approved.",
      "Export and import glossary sheets for those approved languages.",
      "Edit their own profile.",
      "Build and rearrange their own replication playlists.",
      "Edit their own trip reports.",
    ],
    cannot: [
      "Start or queue machine translation runs. That spends money.",
      "Open the article tools or the review queue.",
      "Change anything someone else owns.",
    ],
  },
  contributor: {
    role: "contributor",
    summary: "Owns their own things on the site and nothing else. With proofreading languages, also suggests corrections to translated pages.",
    can: [
      "Edit their own profile.",
      "Build and rearrange their own replication playlists.",
      "Edit their own trip reports.",
      "With proofreading languages from an admin: suggest corrections to any translated paragraph in those languages, in Proofreading, and see each suggestion's outcome.",
    ],
    cannot: [
      "Publish a translation. A suggestion reaches readers only after a translator of the language accepts it.",
      "Approve, lock or unlock pages, edit the glossary or style guide, or start translation runs.",
      "Open the article tools or the review queue.",
      "Change anything someone else owns.",
      "Delete anything outright. Removing a playlist they own hides it everywhere, and the server keeps an archived copy.",
    ],
  },
  proofreader: {
    role: "proofreader",
    summary: "Suggests corrections to translated pages in the languages an admin chose, and nothing else.",
    can: [
      "Suggest corrections to any translated paragraph in their proofreading languages, in Proofreading, and see each suggestion's outcome.",
      "Choose whether to show a public display name for translation credit.",
    ],
    cannot: [
      "Publish a translation. A suggestion reaches readers only after a translator of the language accepts it.",
      "Approve, lock or unlock pages, edit the glossary or style guide, or start translation runs.",
      "Edit a contributor profile, replication playlists, trip reports or index layouts.",
      "Open any other editor tool.",
    ],
  },
  viewer: {
    role: "viewer",
    summary: "A leftover from before invites. Signs in and sees nothing until an admin picks a real role.",
    can: [],
    cannot: ["Open the editor at all."],
  },
};

export const INVITABLE_ROLE_DESCRIPTIONS: readonly RoleDescription[] = [
  ROLE_DESCRIPTIONS.editor,
  ROLE_DESCRIPTIONS.translator,
  ROLE_DESCRIPTIONS.editor_translator,
  ROLE_DESCRIPTIONS.contributor,
  ROLE_DESCRIPTIONS.proofreader,
];
