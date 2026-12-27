import { readFileSync } from "node:fs";
import { hashPassword } from "../src/lib/server/security";

if (process.stdin.isTTY) {
  console.error("Pipe the initial password from a password manager or private file.");
  process.exit(1);
}
const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
if (password.trim().length < 12 || password.length > 128 || /[\r\n]/.test(password)) {
  console.error("Use one password of 12 to 128 characters.");
  process.exit(1);
}
hashPassword(password).then(value => console.log(value));
