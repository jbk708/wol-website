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

export type ReleaseCheck = {
  checked_at?: string;
  version_txt?: string;
  rebuilt_at?: string;
  failed_at?: string;
  error?: string | null;
};

export type ReleaseStatus = {
  checked_at: string | null;
  error: string | null;
  releases: Record<string, ReleaseCheck>;
};

export function formatTime(isoTime: string): string {
  return new Date(isoTime).toLocaleString();
}

export type Announcement = {
  text: string;
  html: string;
};
