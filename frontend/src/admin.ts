export type Me = {
  login_enabled: boolean;
  login: string | null;
  admin: boolean;
  csrf_token: string | null;
};

export type PageVersion = {
  version: string;
  replaced_at: string;
  replaced_by: string;
};

export type ReleaseSettings = {
  pinned: string | null;
  live: string | null;
  releases: string[];
};

export type Announcement = {
  text: string;
  html: string;
};
