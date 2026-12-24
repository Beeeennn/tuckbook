import { chromium } from "playwright";
import fs from "node:fs";
const exe =
  process.env.LOCALAPPDATA +
  "/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-win64/chrome-headless-shell.exe";
export function launch() {
  return chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (fs.existsSync(exe) ? exe : undefined),
  });
}
