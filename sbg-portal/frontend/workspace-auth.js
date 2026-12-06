let authSessionCache;
let authSessionPending;
let authConfigCache;
let authConfigPending;
let pendingOtpChallenge = null;

function isServerAvailable() {
  return /^https?:$/.test(location.protocol);
}

async function loadAuthConfig() {
  if (!isServerAvailable()) return null;
  if (authConfigCache !== undefined) return authConfigCache;
  if (authConfigPending) return authConfigPending;
  authConfigPending = (async () => {
    try {
      authConfigCache = await publicationRequest("/api/auth/config");
      return authConfigCache;
    } catch {
      authConfigCache = null;
      return null;
    } finally {
      authConfigPending = undefined;
    }
  })();
  return authConfigPending;
}

async function loadAuthSession(force = false) {
  if (!isServerAvailable()) {
    authSessionCache = null;
    return null;
  }
  if (!force && authSessionCache !== undefined) return authSessionCache;
  if (authSessionPending && !force) return authSessionPending;
  authSessionPending = (async () => {
    try {
      authSessionCache = await publicationRequest("/api/auth/me");
      return authSessionCache;
    } catch {
      authSessionCache = null;
      return null;
    } finally {
      authSessionPending = undefined;
    }
  })();
  return authSessionPending;
}

function safeNextHash(next) {
  return next && /^#\/[a-z0-9/-]+(?:\?[^\s]*)?$/.test(next) && !next.startsWith("#/login");
}

function roleLabel(role) {
  if (role === "admin") return "Platform Administrator";
  if (role === "club") return "Club / Committee Organiser";
  return "Student";
}

function renderUniversitySignInCard(session, authConfig, next) {
  if (!isServerAvailable()) {
    return `<article class="campus-card"><p class="campus-meta">University service</p><h2>Official account</h2><p>Run the local SBG server (<code>node server.cjs</code>) to sign in with your <code>@dau.ac.in</code> university email.</p></article>`;
  }

  if (session) {
    const groups = liveGroups(demoState());
    const managedNames = (session.managedGroups || []).map(id => groups.find(g => g.id === id)?.name || id);
    const memberNames = (session.memberGroups || []).map(id => groups.find(g => g.id === id)?.name || id);
    const canManage = session.role === "admin" || session.role === "club";
    return `<article class="campus-card" id="universitySessionCard">
      <p class="campus-meta">${esc(roleLabel(session.role))} · ${esc(session.authType === "institutional" ? "University email" : "Access code")}</p>
      <h2>${esc(session.displayName || session.email || session.id)}</h2>
      ${session.email ? `<p>${esc(session.email)}${session.rollNumber ? ` · ${esc(session.rollNumber)}` : ""}</p>` : ""}
      ${managedNames.length ? `<p>Manages: ${esc(managedNames.join(", "))}</p>` : ""}
      ${memberNames.length ? `<p>Active member of: ${esc(memberNames.join(", "))}</p>` : ""}
      <div class="campus-actions">
        ${action("Open workspace", "#/workspace", true)}
        ${action("Campus notices", "#/notifications")}
        ${canManage ? action("Shared rosters", "#/members") : ""}
        ${canManage ? action("Publishing", "#/publishing") : ""}
        <button type="button" class="campus-button" id="universitySignOutBtn">Sign out</button>
      </div>
      <p class="campus-feedback" id="authActionMessage" role="status" tabindex="-1" hidden></p>
    </article>`;
  }

  if (pendingOtpChallenge) {
    return `<article class="campus-card" id="universityAuthCard">
      <p class="campus-meta">University service · Step 2 of 2</p>
      <h2>Enter verification code</h2>
      <p>Enter the 6-digit code sent to <strong>${esc(pendingOtpChallenge.email)}</strong>.</p>
      <form class="campus-form" id="otpVerifyForm">
        <label class="wide">Verification code<input name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code" required></label>
        <div class="wide">
          ${feedback()}
          <div class="campus-actions">
            ${submitButton("Verify & sign in")}
            <button type="button" class="campus-button" id="otpResendBtn">Resend code</button>
            <button type="button" class="campus-button" id="otpResetBtn">Change email</button>
          </div>
        </div>
      </form>
    </article>`;
  }

  const domain = authConfig?.emailDomain || "dau.ac.in";
  const ssoNext = safeNextHash(next) ? next : "#/workspace";
  const ssoAction = authConfig?.ssoConfigured
    ? `<div class="campus-actions" style="margin-bottom:14px">${action("Sign in with University SSO", `/api/auth/sso/login?next=${encodeURIComponent(ssoNext)}`, true)}</div>`
    : "";
  const setupHint = authConfig && !authConfig.otpConfigured && !authConfig.ssoConfigured
    ? `<p class="campus-feedback" role="status">Server notice: Configure <code>RESEND_API_KEY</code>, <code>EMAIL_WEBHOOK_URL</code>, or <code>OIDC_*</code> to enable live sign-in, or use Publishing / Preview mode below.</p>`
    : "";

  return `<article class="campus-card" id="universityAuthCard">
    <p class="campus-meta">University service</p>
    <h2>University sign-in</h2>
    <p>Sign in with your <code>@${esc(domain)}</code> email. New accounts receive Student access; conveners and admins are provisioned separately.</p>
    ${ssoAction}${setupHint}
    <form class="campus-form" id="otpRequestForm">
      <label class="wide">Institutional email<input name="email" type="email" maxlength="160" autocomplete="email" placeholder="student@${esc(domain)}" required></label>
      <label>Full name <small>Optional</small><input name="displayName" type="text" maxlength="120" autocomplete="name"></label>
      <label>Roll number <small>Optional</small><input name="rollNumber" type="text" maxlength="40"></label>
      <div class="wide">${feedback()}${submitButton("Send verification code")}</div>
    </form>
    <p><a href="#/login?view=recover">Account recovery</a> · <a href="#/login?view=register">Club account registration</a></p>
  </article>`;
}

function bindUniversityAuthHandlers(next) {
  const signOutBtn = document.getElementById("universitySignOutBtn");
  signOutBtn?.addEventListener("click", async () => {
    signOutBtn.disabled = true;
    try {
      await publicationRequest("/api/auth/sign-out", "POST", {});
      authSessionCache = null;
      pendingOtpChallenge = null;
      if (signOutBtn.isConnected) signInPreview(new URLSearchParams(next ? { next } : {}));
    } catch (error) {
      if (signOutBtn.isConnected) {
        signOutBtn.disabled = false;
        const msg = document.getElementById("authActionMessage");
        if (msg) {
          msg.setAttribute("role", "alert");
          focusFeedback(msg, error.message);
        }
      }
    }
  });

  const requestForm = document.getElementById("otpRequestForm");
  if (requestForm) {
    bindPublishingForm(requestForm, async values => {
      const email = String(values.email || "").trim().toLowerCase();
      const displayName = String(values.displayName || "").trim();
      const rollNumber = String(values.rollNumber || "").trim();
      const result = await publicationRequest("/api/auth/otp/request", "POST", { email });
      pendingOtpChallenge = { email, challengeId: result.challengeId, displayName, rollNumber };
      if (requestForm.isConnected) signInPreview(new URLSearchParams(next ? { next } : {}));
    });
  }

  const verifyForm = document.getElementById("otpVerifyForm");
  if (verifyForm && pendingOtpChallenge) {
    bindPublishingForm(verifyForm, async values => {
      const user = await publicationRequest("/api/auth/otp/verify", "POST", {
        email: pendingOtpChallenge.email,
        code: String(values.code || "").trim(),
        challengeId: pendingOtpChallenge.challengeId,
        displayName: pendingOtpChallenge.displayName,
        rollNumber: pendingOtpChallenge.rollNumber
      });
      pendingOtpChallenge = null;
      authSessionCache = user;
      setDemoRole("");
      if (!verifyForm.isConnected) return;
      const canUseNext = safeNextHash(next) && (user.role === "admin" || !next.startsWith("#/admin/"));
      location.hash = canUseNext ? next : "#/workspace";
    });

    document.getElementById("otpResendBtn")?.addEventListener("click", async buttonEvent => {
      const btn = buttonEvent.currentTarget;
      btn.disabled = true;
      formError(verifyForm, "");
      try {
        const result = await publicationRequest("/api/auth/otp/request", "POST", { email: pendingOtpChallenge.email });
        pendingOtpChallenge.challengeId = result.challengeId;
        const err = verifyForm.querySelector("[data-form-error]");
        if (err) {
          err.setAttribute("role", "status");
          focusFeedback(err, `A new 6-digit code was sent to ${pendingOtpChallenge.email}.`);
        }
      } catch (error) {
        const err = verifyForm.querySelector("[data-form-error]");
        if (err) err.setAttribute("role", "alert");
        formError(verifyForm, error.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("otpResetBtn")?.addEventListener("click", () => {
      pendingOtpChallenge = null;
      signInPreview(new URLSearchParams(next ? { next } : {}));
    });
  }
}

function renderLoginPage(params, session, authConfig = authConfigCache ?? null) {
  const next = params.get("next");
  campusPage("Workspace access", "SBG portal", publicationSnapshot ? "Sign in with your university email, open publishing, or explore the portal with sample data." : "Choose a role to explore the redesigned workspace with sample data.", `<div class="campus-grid">
    ${renderUniversitySignInCard(session, authConfig, next)}
    ${publicationEntry()}
    <article class="campus-card"><p class="campus-meta">Organisers</p><h2>Club preview</h2><p>Register events, request venues, manage members and file reports.</p><button type="button" class="campus-button primary" data-preview-role="club">Open club preview <span aria-hidden="true">→</span></button></article>
    <article class="campus-card"><p class="campus-meta">Administration</p><h2>Admin preview</h2><p>Review requests, manage spaces and track reporting across campus.</p><button type="button" class="campus-button primary" data-preview-role="admin">Open admin preview <span aria-hidden="true">→</span></button></article>
    </div><p class="campus-note">Preview changes are stored in this browser. Use fictional information when trying a preview form.</p>`);
  bindUniversityAuthHandlers(next);
  app.querySelectorAll("[data-preview-role]").forEach(button => button.addEventListener("click", () => {
    const role = button.dataset.previewRole;
    setDemoRole(role);
    const allowed = safeNextHash(next) && (role === "admin" || !next.startsWith("#/admin/"));
    location.hash = allowed ? next : "#/workspace";
  }));
}

function signInPreview(params) {
  if (params.get("view") === "recover" || params.get("view") === "register") {
    const recovery = params.get("view") === "recover";
    return campusPage(recovery ? "Account recovery" : "Club account registration", "Workspace access", recovery
      ? "University sign-in uses single-use email verification codes — no separate password is stored."
      : "Club convener and deputy permissions are assigned by a Platform Administrator.", `<div class="campus-card">
      <h2>${recovery ? "Request a fresh sign-in code" : "Request organiser access"}</h2>
      <p>${recovery ? "Enter your @dau.ac.in email on the login page to receive a new 6-digit verification code." : "Sign in once with your @dau.ac.in email, then ask your SBG Platform Administrator to grant your group role."}</p>
      ${action("Go to university sign-in", "#/login", true)}</div>`, action("Back to login", "#/login"));
  }
  const routeHash = location.hash;
  renderLoginPage(params, authSessionCache ?? null, authConfigCache ?? null);
  if (isServerAvailable() && (authSessionCache === undefined || authConfigCache === undefined)) {
    void Promise.all([loadAuthSession(authSessionCache === undefined), loadAuthConfig()]).then(([session, authConfig]) => {
      if (location.hash === routeHash && (session || authConfig)) renderLoginPage(params, session, authConfig);
    });
  }
}

function requirePreview(admin = false) {
  const role = demoRole();
  if (role && (!admin || role === "admin")) return true;
  const href = `#/login?${new URLSearchParams({ next: location.hash })}`;
  campusPage("Open a workspace preview", "SBG portal", admin ? "This page is part of the administrator workspace." : "Booking and organiser tools are available inside the workspace.", `<div class="campus-card"><h2>${admin ? "Admin preview" : "Club or admin preview"}</h2><p>Explore this workflow using sample data in your browser.</p>${action("Choose a preview role", href, true)}</div>`);
  return false;
}

function renderLiveWorkspace(session) {
  const groups = liveGroups(demoState());
  if (session.role === "student") {
    const memberNames = (session.memberGroups || []).map(id => groups.find(g => g.id === id)?.name || id);
    campusPage("Student account", "SBG portal", `Signed in as ${session.email || session.id}.`, `
      <div class="campus-grid">
        <article class="campus-card"><p class="campus-meta">Access level</p><h2>Student</h2><p>Students can browse public events, clubs, and personalised member updates once feeds are enabled. Only club conveners, deputies, or admins can manage rosters.</p>${action("Browse events", "#/events", true)}</article>
        <article class="campus-card"><p class="campus-meta">Memberships</p><h2>${memberNames.length} active ${memberNames.length === 1 ? "club" : "clubs"}</h2><p>${memberNames.length ? esc(memberNames.join(", ")) : "You are not currently listed on any club roster."}</p></article>
      </div>`,
      action("Switch account", "#/login") + `<button class="campus-button" type="button" id="liveWorkspaceSignOut">Sign out</button>`);
  } else {
    const admin = session.role === "admin";
    const groupId = session.group || session.managedGroups?.[0];
    const groupName = groups.find(g => g.id === groupId)?.name || groupId || "All campus groups";
    const tools = [
      ["Campus notices", "Read campus-wide and members-only notices.", "notifications"],
      ["Master schedule", "Check approved venue bookings across campus.", "schedule"],
      ["Shared rosters", "Add, edit, import CSV, mark resigned, and export club members.", "members"],
      ["Live publishing", "Submit events, review requests, and update group profiles.", "publishing"],
      ["Book a venue", "Request campus spaces with conflict and capacity checks.", "booking"],
      ["Event reports", "Submit post-event documentation and track reporting.", "reports"],
      ["Public events", "View the live published campus programme.", "events"]
    ];
    campusPage(admin ? "Admin workspace" : "Club workspace", "SBG portal · live", admin ? `Signed in as ${session.email || session.id} (Platform Administrator).` : `Organiser tools for ${groupName} (${session.email || session.id}).`, `
      <div class="campus-grid">${tools.map(([label, desc, routeName]) => `<article class="campus-card"><h3>${label}</h3><p>${desc}</p>${action(`Open ${label.toLowerCase()}`, `#/${routeName}`)}</article>`).join("")}</div>`,
      action("Switch account / preview", "#/login") + `<button class="campus-button" type="button" id="liveWorkspaceSignOut">Sign out</button>`);
  }
  document.getElementById("liveWorkspaceSignOut")?.addEventListener("click", async () => {
    await publicationRequest("/api/auth/sign-out", "POST", {});
    authSessionCache = null;
    location.hash = "#/login";
  });
}

function workspacePage() {
  if (demoRole()) {
    const data = demoState();
    const admin = demoRole() === "admin";
    const scope = items => admin ? items : items.filter(item => item.group === defaultDemoGroup);
    const metrics = [
      [scope(data.bookings).filter(item => item.status === "Pending").length, "Pending bookings"],
      [scope(data.events).filter(item => item.status === "Pending").length, "Pending events"],
      [scope(data.bookings).filter(item => item.status === "Approved" && item.through >= campusToday()).length, "Upcoming bookings"]
    ];
    const areas = admin ? [
      ["Booking requests", "Review venue requests and resolve schedule conflicts.", "admin/requests"],
      ["Event registrations", "Review campus events before publishing them to the calendar.", "admin/event-requests"],
      ["Manage groups", "Maintain public club and committee profiles and their rosters.", "admin/clubs"],
      ["Manage venues", "Edit venue capacity and availability for bookings.", "admin/venues"],
      ["Report tracking", "Track outstanding reports, exemptions and submitted documents.", "admin/event-reports"],
      ["Archive", "Manage past event records.", "archives"],
      ["Portal settings", "Set links to governance documents and report templates.", "admin/settings"]
    ] : [
      ["Book a venue", "Check available spaces and submit a booking request.", "booking"],
      ["My bookings", "Track approvals and change pending requests.", "my-bookings"],
      ["Manage events", "Register your events for SBG approval.", "manage-events"],
      ["Event reports", "File post-event documentation and review your submissions.", "reports"],
      ["Members", "Maintain the active and past roster.", "members"],
      ["Group profile", "Update the public profile for your club or committee.", "committee"],
      ["Booking policy", "Check timelines and venue approval rules.", "policy"]
    ];
    areas.splice(2, 0, ["Master schedule", "See approved bookings and filter by venue.", "schedule"]);
    campusPage(admin ? "Admin workspace" : "Club workspace", "SBG portal · preview", admin ? "Review requests and coordinate the campus schedule." : `Organiser tools for ${groupNames(defaultDemoGroup, data)}.`, `
      <div class="campus-metrics">${metrics.map(([value, label]) => `<div><strong>${value}</strong><span>${label}</span></div>`).join("")}</div>
      <h2 class="campus-heading">Workspace tools</h2><div class="campus-grid">${areas.map(([label, description, routeName]) => `<article class="campus-card"><h3>${label}</h3><p>${description}</p>${action(`Open ${label.toLowerCase()}`, `#/${routeName}`)}</article>`).join("")}</div>`,
      action("View preview events", "#/events?view=preview") + `<button class="campus-button" type="button" id="leavePreview">Leave preview</button>`);
    document.getElementById("leavePreview").addEventListener("click", () => { setDemoRole(""); location.hash = "#/login"; });
    return;
  }

  if (!isServerAvailable()) {
    requirePreview();
    return;
  }
  const routeHash = location.hash;
  if (authSessionCache) {
    renderLiveWorkspace(authSessionCache);
    return;
  }
  if (authSessionCache === null) {
    requirePreview();
    return;
  }
  campusPage("Workspace", "SBG portal", "Checking your session…", "");
  void loadAuthSession(true).then(session => {
    if (location.hash !== routeHash) return;
    if (session) renderLiveWorkspace(session);
    else requirePreview();
  });
}
