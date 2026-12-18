import { useCallback, useEffect, useState } from "react";
import type { Me } from "../admin.ts";
import { fetchJson, sendJson } from "../api.ts";
import useDocumentTitle from "../useDocumentTitle.ts";
import AnnouncementEditor from "./admin/AnnouncementEditor.tsx";
import PageEditor from "./admin/PageEditor.tsx";
import ReleasePin from "./admin/ReleasePin.tsx";

export default function Admin() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");

  useDocumentTitle("Admin");

  const loadMe = useCallback(
    () =>
      fetchJson<Me>("/api/auth/me")
        .then(setMe)
        .catch((e: Error) => setError(e.message)),
    [],
  );

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  function signOut(csrfToken: string) {
    sendJson("POST", "/api/auth/logout", {}, csrfToken)
      .then(loadMe)
      .catch((e: Error) => setError(e.message));
  }

  if (error) {
    return <p role="alert">Could not load the admin page: {error}</p>;
  }
  if (!me) {
    return null;
  }
  return (
    <>
      <h1>Admin</h1>
      {me.login && me.csrf_token ? (
        <p className="admin-row">
          Signed in to GitHub as {me.login}.
          <button type="button" onClick={() => signOut(me.csrf_token ?? "")}>
            Sign out
          </button>
        </p>
      ) : (
        <SignIn enabled={me.login_enabled} />
      )}
      {me.login && !me.admin && (
        <p role="alert">
          The GitHub user {me.login} is not an admin. Ask an admin to add you to
          the admin list.
        </p>
      )}
      {me.admin && me.csrf_token && <AdminTools csrfToken={me.csrf_token} />}
    </>
  );
}

function SignIn({ enabled }: { enabled: boolean }) {
  if (!enabled) {
    return (
      <p>
        Admin sign-in is off on this server. The server needs a GitHub OAuth app
        and a session secret. See <code>deploy/README.md</code> in the code.
      </p>
    );
  }
  return (
    <p>
      Lab admins can edit the site here.{" "}
      <a href="/api/auth/login">Sign in with GitHub</a>
    </p>
  );
}

function AdminTools({ csrfToken }: { csrfToken: string }) {
  return (
    <>
      <PageEditor csrfToken={csrfToken} />
      <AnnouncementEditor csrfToken={csrfToken} />
      <ReleasePin csrfToken={csrfToken} />
    </>
  );
}
