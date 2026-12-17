import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const dir = new URL("../dist/downloads/", import.meta.url);
const release = JSON.parse(await readFile(new URL("mobile-release.json", dir), "utf8"));
const filename = "sproutsync-preview.apk";
if (!release.available || release.channel !== "Internal Android build" ||
    release.filename !== filename || release.url !== "/downloads/" + filename) {
  throw new Error("Expected a hosted Android release. Do not deploy a USB test build.");
}
const apk = await readFile(new URL(filename, dir));
if (apk.readUInt32LE(0) !== 0x04034b50 || apk.length !== release.size_bytes ||
    createHash("sha256").update(apk).digest("hex") !== release.sha256) {
  throw new Error("The packaged APK is missing, incomplete, or does not match the release metadata.");
}
console.log("Verified the packaged Android download", release.version, release.build_number);
