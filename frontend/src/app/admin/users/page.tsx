import {
  CheckCircle2, ChevronDown, CircleAlert, KeyRound, LockKeyhole, Pencil, RefreshCw,
  ShieldCheck, UserCheck, UserPlus, UserRound, UserRoundMinus,
} from "lucide-react";
import { StaffHeader } from "@/app/admin/bookings/staff-header";
import { DeleteRecord, ListWorkspace } from "@/app/admin/cleanup/delete-record";
import { database } from "@/lib/server/database";
import { requireStaff } from "@/lib/server/staff";
import { listUsers } from "@/lib/server/users";
import { changeOwnPassword, createUser, editUser, resetUserPassword, setUserActive } from "./actions";
import { SubmitButton } from "./submit-button";

export const metadata = { title: "Account settings", robots: { index: false, follow: false } };

type User = Awaited<ReturnType<typeof listUsers>>[number];
type Account = Pick<User, "id" | "name" | "username" | "role">;
type Query = Promise<{ notice?: string | string[] }>;

function roleLabel(account: Account) {
  if (account.id === "superadmin") return "Super Admin";
  return account.role === "admin" ? "Admin" : "Staff";
}

const successes = new Map([
  ["created", "Account created. Share the sign-in details privately and ask the user to choose a personal password."],
  ["updated", "Account updated."],
  ["reset", "Password reset. The new password is ready to use. Share it privately with the user."],
  ["enabled", "Account enabled. The user can sign in again."],
  ["disabled", "Account disabled. The user can no longer sign in."],
]);

const errors = new Map([
  ["invalid", "Check the required fields and try again."],
  ["taken", "That username is already in use. Choose another username."],
  ["mismatch", "The new passwords do not match. Enter the same password in both fields."],
  ["wrong", "The current password was incorrect. Please try again."],
  ["stale", "The account changed while you were editing. Review the latest details before trying again."],
  ["denied", "You don’t have permission to make that change."],
  ["offline", "We couldn’t verify the change. Refresh this page and check the account before trying again."],
  ["limit", "Too many attempts. Please wait and try again later."],
  ["weak", "Choose a stronger password with 12 to 128 characters."],
]);

const panel = "min-w-0 rounded-2xl border border-[#dce5df] bg-white";
const field = "mt-1.5 block h-11 w-full min-w-0 rounded-xl border border-[#becdc6] bg-white px-3 text-base font-medium";
const fields = "grid min-w-0 gap-4 text-sm font-bold sm:grid-cols-2 [&>label]:min-w-0";
const help = "text-sm font-medium leading-relaxed text-[#52695f]";
const disclosure = "group min-w-0 open:order-last open:basis-full";
const summary = "inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-[#dce5df] bg-white px-3 text-sm font-bold hover:bg-[#f4f7f5] group-open:border-[#829e90] group-open:bg-[#edf4ef] [&::-webkit-details-marker]:hidden";
const expanded = "mt-3 grid min-w-0 gap-4 rounded-xl bg-[#f4f7f5] p-4 sm:p-5";

function Notice({ value, admin }: { value?: string | string[]; admin: boolean }) {
  if (typeof value !== "string") return null;
  const success = admin ? successes.get(value) : undefined;
  const message = success ?? errors.get(value);
  if (!message) return null;
  const Icon = success ? CheckCircle2 : CircleAlert;
  return (
    <p role={success ? "status" : "alert"}
      className={"mb-5 flex items-start gap-2.5 rounded-xl p-4 text-sm font-bold " +
        (success ? "bg-emerald-100 text-emerald-950" : "bg-amber-100 text-amber-950")}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> {message}
    </p>
  );
}

function NewPasswordFields() {
  return (
    <div>
      <div className={fields}>
        <label>New password
          <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className={field} />
        </label>
        <label>Confirm new password
          <input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className={field} />
        </label>
      </div>
      <p className="mt-2 text-xs font-medium text-[#52695f]">Use 12 to 128 characters.</p>
    </div>
  );
}

function PersonalAccount({ account }: { account: Account }) {
  const Icon = account.role === "admin" ? ShieldCheck : UserRound;
  return (
    <section aria-label="Personal details" className={panel + " grid overflow-hidden lg:grid-cols-[300px_minmax(0,1fr)]"}>
      <div className="min-w-0 bg-[#102e26] p-5 text-white sm:p-6">
        <div className="flex items-center gap-2 text-sm font-bold text-[#d3fa62]">
          <Icon size={19} aria-hidden="true" /> {roleLabel(account)}
        </div>
        <p className="mt-3 text-2xl font-extrabold tracking-tight wrap-anywhere">{account.name}</p>
        <p className="mt-1 text-sm font-semibold text-[#c8d7d0] wrap-anywhere">@{account.username}</p>
      </div>
      <form aria-label="Change my password" action={changeOwnPassword} className="grid min-w-0 gap-4 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
          <LockKeyhole size={19} aria-hidden="true" /> Change my password
        </h2>
        <input type="hidden" autoComplete="username" value={account.username} readOnly />
        <label className="min-w-0 text-sm font-bold">Current password
          <input name="currentPassword" type="password" autoComplete="current-password" required className={field} />
        </label>
        <NewPasswordFields />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={help}>Sign in again after changing your password.</p>
          <SubmitButton label="Change password" />
        </div>
      </form>
    </section>
  );
}

function IdentityFields({ user, self = false, owner }: { user?: User; self?: boolean; owner: boolean }) {
  const chooseRole = owner && !self;
  return (
    <div>
      <div className={fields + (chooseRole ? " lg:grid-cols-[1fr_1fr_148px]" : "")}>
        <label>Full name
          <input name="name" defaultValue={user?.name} required maxLength={80} pattern=".*\S.*" autoComplete="off" className={field} />
        </label>
        <label>Username
          <input name="username" defaultValue={user?.username} required minLength={3} maxLength={40}
            pattern={"[A-Za-z0-9][A-Za-z0-9._\\-]{2,39}"} title="Start with a letter or number and use only letters, numbers, dots, hyphens or underscores."
            autoCapitalize="none" spellCheck={false} autoComplete="off" className={field} />
        </label>
        {chooseRole && <label>Role
          <select name="role" defaultValue={user?.role ?? "staff"} required className={field}>
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
        </label>}
        {!self && !owner && <input type="hidden" name="role" value="staff" />}
      </div>
      <p className="mt-2 text-xs leading-5 text-[#52695f]">
        Usernames need 3 to 40 characters. Start with a letter or number. You can also use dots, hyphens and underscores.
      </p>
    </div>
  );
}

function CreateAccount({ owner }: { owner: boolean }) {
  return (
    <details className="group border-b border-[#e5ece7] px-4 py-4 sm:px-6">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-xl bg-[#d3fa62] px-4 text-sm font-extrabold hover:bg-[#c4ed48] [&::-webkit-details-marker]:hidden">
        <UserPlus size={17} aria-hidden="true" /> Create user
        <ChevronDown size={15} className="group-open:rotate-180" aria-hidden="true" />
      </summary>
      <form aria-label="Create user" action={createUser} autoComplete="off" className={expanded}>
        {!owner && <p className={help}>New accounts start as Staff. Only the Super Admin can give someone Admin access.</p>}
        <IdentityFields owner={owner} />
        <NewPasswordFields />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={help + " max-w-xl"}>The user can sign in immediately. Share the password privately and ask them to change it in My account.</p>
          <SubmitButton label="Create user" />
        </div>
      </form>
    </details>
  );
}

function Target({ user }: { user: User }) {
  return (
    <>
      <input type="hidden" name="id" value={user.id} />
      <input type="hidden" name="revision" value={user.revision} />
    </>
  );
}

function AccountRow({ user, self, owner }: { user: User; self: boolean; owner: boolean }) {
  const readOnly = !self && (user.id === "superadmin" || (user.role === "admin" && !owner));
  const controls = "manage-" + user.id;
  const StateIcon = user.active ? UserRoundMinus : UserCheck;
  const action = user.active ? "Disable account" : "Enable account";
  return (
    <article aria-label={user.username} className="flex min-w-0 flex-wrap items-center gap-2 px-4 py-5 sm:px-6">
      <div className="mr-auto min-w-0 basis-full pb-2 lg:min-w-60 lg:flex-1 lg:pb-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-extrabold wrap-anywhere">{user.name}</h3>
          {self && <span className="rounded-full bg-[#edf4ef] px-2 py-0.5 text-xs font-bold">You</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-[#52695f]">
          <span className="wrap-anywhere">@{user.username}</span>
          <span>{roleLabel(user)}</span>
          <span className={"flex items-center gap-1.5 text-xs font-bold " + (user.active ? "text-emerald-800" : "text-slate-600")}>
            <span className={"size-2 rounded-full " + (user.active ? "bg-emerald-600" : "bg-slate-400")} />
            {user.active ? "Active" : "Disabled"}
          </span>
        </div>
      </div>
      {readOnly && (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#f4f7f5] px-3 py-2 text-xs font-semibold text-[#52695f]">
          <LockKeyhole size={14} aria-hidden="true" /> Protected account
        </span>
      )}
      {!readOnly && <details name={controls} className={disclosure}>
        <summary className={summary}><Pencil size={15} aria-hidden="true" /> Edit account</summary>
        <form action={editUser} aria-label="Edit account" autoComplete="off" className={expanded}>
          <Target user={user} />
          <IdentityFields user={user} self={self} owner={owner} />
          <div><SubmitButton label="Save changes" /></div>
        </form>
      </details>}
      {!self && !readOnly && <>
        <details name={controls} className={disclosure}>
          <summary className={summary}><KeyRound size={15} aria-hidden="true" /> Reset password</summary>
          <form action={resetUserPassword} aria-label="Reset password" autoComplete="off" className={expanded}>
            <Target user={user} />
            <p className={help}>Set a new password for <strong className="wrap-anywhere">{user.name}</strong>. Share it privately and ask them to change it after signing in.</p>
            <NewPasswordFields />
            <div><SubmitButton label="Reset password" /></div>
          </form>
        </details>
        <details name={controls} className={disclosure}>
          <summary className={summary + (user.active ? " text-red-800" : " text-emerald-800")}>
            <StateIcon size={15} aria-hidden="true" /> {action}
          </summary>
          <form action={setUserActive} aria-label={action} className={expanded}>
            <Target user={user} />
            <input type="hidden" name="active" value={user.active ? "0" : "1"} />
            <p className={help}>
              <strong className="wrap-anywhere">{user.name}</strong> {user.active
                ? "will lose access to the staff area. Their account will stay on this list so you can enable it again."
                : "will be able to sign in again with their existing password."}
            </p>
            <div><SubmitButton label={user.active ? "Confirm disable" : "Confirm enable"} danger={user.active} /></div>
          </form>
        </details>
        {owner && <DeleteRecord kind="user" id={user.id} label={`@${user.username}`} />}
      </>}
    </article>
  );
}

async function StaffAccounts({ currentId }: { currentId: string }) {
  const owner = currentId === "superadmin";
  const users = await database().then(db => listUsers(db)).catch(() => null);
  return (
    <section aria-labelledby="staff-title" className="mt-9">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id="staff-title" className="text-2xl font-extrabold tracking-tight">All accounts</h2>
        {users && <span className="rounded-full bg-[#e0ebe4] px-3 py-1 text-xs font-bold">{users.length}</span>}
      </div>
      {users ? (
        <div className={panel}>
          <CreateAccount owner={owner} />
          <div className="divide-y divide-[#e5ece7]">
            {users.map(user => <AccountRow key={user.id + "-" + user.revision} user={user} self={user.id === currentId} owner={owner} />)}
          </div>
        </div>
      ) : (
        <div role="alert" className="rounded-xl bg-amber-50 p-5 text-sm text-amber-950">
          <p>Couldn’t load the staff accounts. Refresh the list before making changes.</p>
          <form action="/admin/users" method="get">
            <button className="mt-2 inline-flex min-h-11 items-center gap-2 font-bold underline"><RefreshCw size={15} /> Refresh accounts</button>
          </form>
        </div>
      )}
    </section>
  );
}

export default async function AccountPage({ searchParams }: { searchParams: Query }) {
  const account = await requireStaff();
  const { notice } = await searchParams;
  const admin = account.role === "admin";
  return (
    <ListWorkspace>
      <StaffHeader active="users" />
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        <h1 className="mb-5 text-3xl font-extrabold tracking-tight sm:text-4xl">{admin ? "Staff accounts" : "My account"}</h1>
        <Notice value={notice} admin={admin} />
        <PersonalAccount account={account} />
        {admin && <StaffAccounts currentId={account.id} />}
      </main>
    </ListWorkspace>
  );
}
