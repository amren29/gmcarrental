import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createClient } from "@libsql/client";
import { initialize } from "../src/lib/server/database";
import { issueSession, sessionUser, revokeSession, hashPassword } from "../src/lib/server/security";
import { manageUser, changePassword, listUsers } from "../src/lib/server/users";

const key = () => randomBytes(20).toString("base64url");
async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  const secret = key();
  await db.execute("CREATE TABLE staff_sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL)");
  await db.execute("INSERT INTO staff_sessions VALUES ('obsolete', 9999999999999)");
  await initialize(db, await hashPassword(secret));
  const root = (await listUsers(db))[0];
  const pass = key();
  const fields = { name: "Counter Staff", username: "Desk01", role: "staff" as const, password: pass };
  assert.equal(await manageUser(db, root, "create", fields), "created");
  const staff = (await listUsers(db)).find(u => u.username === "desk01")!;
  return { db, root, staff, secret, pass, fields };
}

test("bootstrap is permanent, removes old shared sessions, hashes credentials and never resets an account", async t => {
  const { db, root, secret } = await fixture(t);
  assert.equal(root.id, "superadmin");
  assert.equal((await db.execute("SELECT * FROM staff_sessions")).rows.length, 0);
  await assert.rejects(db.execute("INSERT INTO staff_sessions VALUES ('obsolete', 9999999999999)"));
  assert.equal(JSON.stringify(await listUsers(db)).includes("password"), false);
  const next = key();
  assert.equal(await changePassword(db, root, secret, next), "changed");
  await initialize(db, await hashPassword(secret));
  assert.equal(await issueSession(db, "superadmin", secret), null);
  assert.ok(await issueSession(db, "SUPERADMIN", next));
  const saved = await db.execute("SELECT password_hash FROM staff_users");
  assert.equal(JSON.stringify(saved.rows).includes(next), false);
});

test("only permitted admins can manage accounts and a role change ends the old session", async t => {
  const { db, root, staff, fields, pass } = await fixture(t);
  const target = { id: staff.id, revision: staff.revision };
  assert.equal(await manageUser(db, staff, "create", { ...fields, username: "another" }), "denied");
  assert.equal(await manageUser(db, root, "create", { ...fields, username: "DESK01" }), "taken");
  assert.equal(await manageUser(db, root, "active", { id: root.id, revision: root.revision, active: false }), "denied");
  assert.equal(await manageUser(db, root, "create", { ...fields, username: "bad name" }), "invalid");
  const token = await issueSession(db, "Desk01", pass);
  assert.ok(token);
  assert.equal(await manageUser(db, root, "edit", { ...target, ...fields, role: "admin" }), "updated");
  assert.equal(await sessionUser(db, token), null);
  const admin = (await listUsers(db)).find(u=>u.id===staff.id)!;
  assert.equal(await manageUser(db, admin, "reset", { id:root.id, revision:root.revision,password:key() }), "denied");
  assert.equal(await manageUser(db, admin, "create", { ...fields, username:"second",role:"admin" }), "denied");
  assert.equal(await manageUser(db, admin, "create", { ...fields, username:"second" }), "created");
  assert.equal(await manageUser(db, root, "active", { ...target, active:false }), "stale");
});

test("password changes, suspension, logout and expiry invalidate only the intended sessions", async t => {
  const { db, root, secret, staff, pass } = await fixture(t);
  const target = { id: staff.id, revision: staff.revision };
  const token = await issueSession(db, "desk01", pass);
  const adminToken = await issueSession(db, root.username, secret);
  assert.ok(token && adminToken);
  assert.equal(await changePassword(db,staff, key(),key()),"wrong");
  assert.equal(await changePassword(db,staff, pass,"short"),"weak");
  assert.equal(await manageUser(db,root,"active",{...target,active:false}),"disabled");
  assert.equal(await sessionUser(db,token),null);
  assert.equal(await issueSession(db,"desk01",pass),null);
  assert.equal(await manageUser(db,root,"active",{...target,revision:1,active:true}),"enabled");
  assert.equal(await sessionUser(db,token),null);
  const active = await issueSession(db,"desk01",pass);
  assert.ok(active);
  assert.equal(await manageUser(db,root,"reset",{...target,revision:2,password:key()}),"reset");
  assert.equal(await sessionUser(db,active),null);
  assert.equal((await sessionUser(db,adminToken))?.id,root.id);
  await revokeSession(db,adminToken);
  assert.equal(await sessionUser(db,adminToken),null);
  const expiring = await issueSession(db,root.username,secret);
  assert.ok(expiring);
  await db.execute("UPDATE staff_user_sessions SET expires = 0");
  assert.equal(await sessionUser(db,expiring),null);
});
