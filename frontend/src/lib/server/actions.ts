"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { database } from "./database";
import { decideTripChange } from "./customer-trip";
import { changeStatus, recordHandover } from "./requests";
import { checkLimit, clearLoginLimit, issueSession, revokeSession, SESSION_LIFETIME, usernamePattern } from "./security";
import { requireStaff, sessionCookie } from "./staff";

const path = "/admin";
export async function login(form: FormData) {
  const candidate = form instanceof FormData ? form.get("password") : null;
  const value = form instanceof FormData ? form.get("username") : null;
  const username = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (typeof candidate !== "string" || candidate.length > 128 || !usernamePattern.test(username)) {
    redirect("/admin/login?error=invalid");
  }
  let error = "";
  try {
    const db = await database();
    const requestHeaders = await headers();
    if (!await checkLimit(db, requestHeaders, "signins") || !await checkLimit(db, requestHeaders, "login", username)) {
      error = "limit";
    } else {
      const token = await issueSession(db, username, candidate);
      if (token) {
        await clearLoginLimit(db, requestHeaders, username);
        const store = await cookies();
        store.set("gm_staff", "", { path, maxAge: 0 });
        store.set(sessionCookie, token, {
          httpOnly: true, sameSite: "strict", path, secure: process.env.NODE_ENV === "production",
          maxAge: SESSION_LIFETIME,
        });
      } else {
        error = "invalid";
      }
    }
  } catch {
    error = "offline";
  }
  redirect(error ? `/admin/login?error=${error}` : "/admin/dashboard");
}

export async function logout() {
  const store = await cookies();
  const token = store.get(sessionCookie)?.value;
  store.set(sessionCookie, "", { path, maxAge: 0 });
  if (token) {
    try {
      await revokeSession(await database(), token);
    } catch {
      redirect("/admin/login?error=offline");
    }
  }
  redirect("/admin/login");
}

function inboxParams(form: FormData) {
  if (!(form instanceof FormData)) redirect("/admin/bookings?notice=stale");
  const filter = String(form.get("filter"));
  const referenceFilter = String(form.get("referenceFilter") ?? "").trim();
  const page = String(form.get("page"));
  const search = new URLSearchParams();
  if (["all", "pending", "confirmed", "changes", "active", "returned", "declined", "cancelled"].includes(filter)) search.set("status", filter);
  if (/^[1-9]\d{0,5}$/.test(page)) search.set("page", page);
  if (/^GM-[A-F0-9]{12}$/.test(referenceFilter)) search.set("reference", referenceFilter);
  else if (referenceFilter && referenceFilter.length <= 100) search.set("q", referenceFilter);
  const selected = form.get("reference");
  if (typeof selected === "string" && /^GM-[A-F0-9]{12}$/.test(selected)) search.set("open", selected);
  return search;
}

function reviewedVersion(form: FormData, search: URLSearchParams) {
  const [version, duplicate] = form.getAll("staffVersion");
  if (typeof version !== "string" || !version || version.length > 512 || duplicate !== undefined) {
    search.set("notice", "stale");
    redirect("/admin/bookings?" + search);
  }
  return version;
}

export async function updateStatus(form: FormData) {
  await requireStaff();
  const search = inboxParams(form);
  const reference = String(form.get("reference"));
  const status = String(form.get("status"));
  const version = reviewedVersion(form, search);
  try {
    search.set("notice", await changeStatus(await database(), reference, status, version));
  } catch {
    search.set("notice", "offline");
  }
  redirect(`/admin/bookings?${search}`);
}

export async function reviewTripChange(form: FormData) {
  await requireStaff();
  const search = inboxParams(form);
  const reference = form.get("reference");
  const id = form.get("proposalId");
  const decision = form.get("decision");
  if (typeof reference !== "string" || !/^GM-[A-F0-9]{12}$/.test(reference) ||
      typeof id !== "string" || !id || id.length > 128 || (decision !== "approve" && decision !== "decline")) {
    search.set("notice", "stale");
    redirect(`/admin/bookings?${search}`);
  }
  try {
    const result = await decideTripChange(await database(), reference, id, decision);
    if (result === "approved" || result === "rejected") {
      // The decided booking is no longer in the "changes" filter. Keep that
      // queue open and let the page retrieve the exact decision separately.
      search.set("reviewed", reference);
      search.set("change", id);
    } else {
      search.set("notice", result === "conflict" ? "change-conflict" : result);
    }
  } catch {
    search.set("notice", "offline");
  }
  redirect("/admin/bookings?" + search + (search.has("reviewed") ? "#booking-update" : ""));
}

export async function saveHandover(form: FormData) {
  const actor = await requireStaff();
  const search = inboxParams(form);
  const reference = String(form.get("reference"));
  const version = reviewedVersion(form, search);
  const action = form.get("action");
  const km = form.get("odometer");
  const fuel = form.get("fuel");
  const notes = form.get("notes") ?? "";
  let override: { token: string; reason: string } | undefined;
  if (form.has("overridePayment") || form.has("overrideReason")) {
    if (actor.id !== "superadmin" || actor.role !== "admin") {
      search.set("notice", "denied");
      redirect(`/admin/bookings?${search}`);
    }
    const reason = form.get("overrideReason");
    const token = (await cookies()).get(sessionCookie)?.value;
    if (action !== "pickup" || form.getAll("overridePayment").length !== 1 || form.get("overridePayment") !== "yes" ||
        form.getAll("overrideReason").length !== 1 || typeof reason !== "string" || !token) {
      search.set("notice", "override-invalid");
      redirect(`/admin/bookings?${search}`);
    }
    override = { token, reason };
  }
  if ((action !== "pickup" && action !== "return") ||
      typeof km !== "string" || !/^\d{1,7}$/.test(km) ||
      typeof fuel !== "string" || !/^\d{1,3}$/.test(fuel) ||
      typeof notes !== "string") {
    search.set("notice", "invalid");
    redirect(`/admin/bookings?${search}`);
  }
  try {
    const result = await recordHandover(await database(), reference, action, {
      odometer: Number(km), fuel: Number(fuel), notes: notes.trim(), early: form.get("early") === "yes",
    }, version, override);
    search.set("notice", result === "updated" ? action : result);
  } catch {
    search.set("notice", "offline");
  }
  redirect(`/admin/bookings?${search}`);
}
