/**
 * Checks for a new Alejandra release and, when there is one, bumps the
 * dependency and runs the checks. It doesn't commit or publish anything: the
 * daily maintenance automation runs it locally, then does any fixing, review,
 * PR and release itself.
 *
 * Exits with code 1 when the checks fail after a bump.
 */
import { $, CargoToml, semver } from "automation";

const rootDirPath = $.path(import.meta.dirname!).parentOrThrow();
const cargoToml = new CargoToml(rootDirPath.join("Cargo.toml"));
const currentVersion = getAlejandraCargoTomlTag(cargoToml.text());

$.logStep("Getting latest version...");
const latestVersion = await getLatestAlejandraVersion();
if (semver.compare(semver.parse(currentVersion), semver.parse(latestVersion)) >= 0) {
  $.log("No new update found. Exiting.");
  Deno.exit(0);
}

$.log(`Found new version: ${currentVersion} -> ${latestVersion}`);
$.logStep("Updating Cargo.toml...");
const isPatchBump = semver.parse(currentVersion).major === semver.parse(latestVersion).major
  && semver.parse(currentVersion).minor === semver.parse(latestVersion).minor;
cargoToml.replaceAll(`tag = "${currentVersion}"`, `tag = "${latestVersion}"`);
// Alejandra is a git dependency, so cargo has to resolve it at the new tag
await $`cargo update -p alejandra`;

// a failing check is left for the maintenance automation to fix, and it also
// reviews every minor bump for new or changed options, so this only reports.
$.logStep("Running checks (test + clippy + wasm build)...");
const checks = await runChecks();
const summary = `Updated Alejandra ${currentVersion} -> ${latestVersion} (${isPatchBump ? "patch" : "minor"}).`;
if (!checks.passed) {
  $.log(checks.output);
  $.logError("Error", `${summary} Checks failed.`);
  Deno.exit(1);
}
$.log(`${summary} Checks passed.`);

// the checks a release has to pass. clippy denies warnings like CI does, and
// the wasm release build is included because that is what actually ships.
// `inheritPiped` + `captureCombined` streams the output live while also
// capturing it for the summary at the end.
async function runChecks(): Promise<{ passed: boolean; output: string }> {
  const results = [];
  for (const command of checkCommands()) {
    results.push(await capture(command()));
  }
  const failures = results.filter((r) => r.code !== 0);
  return {
    passed: failures.length === 0,
    output: failures.map((r) => r.combined).join("\n\n"),
  };
}

function capture(command: ReturnType<typeof $>) {
  return command
    .stdout("inheritPiped")
    .stderr("inheritPiped")
    .captureCombined()
    .noThrow();
}

// a function (not a top-level const) so it is hoisted -- `runChecks` is called
// from top-level code above before a const declared here would be initialized.
function checkCommands() {
  return [
    () => $`cargo test`,
    () => $`cargo clippy --all-targets --all-features -- -D warnings`,
    () => $`cargo build --target wasm32-unknown-unknown --features wasm --release`,
  ];
}

function getAlejandraCargoTomlTag(text: string) {
  const match = text.match(/^alejandra = \{ git = "https:\/\/github\.com\/kamadorueda\/alejandra", tag = "([^"]+)"/m);
  const tag = match?.[1];
  if (tag == null) {
    throw new Error("Could not find the alejandra tag in Cargo.toml.");
  }
  $.logLight("Found alejandra tag in Cargo.toml:", tag);
  return tag;
}

// Alejandra stopped publishing to crates.io after 3.1.0, so its GitHub
// releases are the source of truth
async function getLatestAlejandraVersion() {
  const data = await $.request("https://api.github.com/repos/kamadorueda/alejandra/releases/latest")
    .header(getGitHubHeaders())
    .json<{ tag_name?: string }>();
  const version = data.tag_name;
  if (version == null || semver.tryParse(version) == null) {
    throw new Error(`Could not find the latest release of Alejandra: ${JSON.stringify(data)}`);
  }
  $.logLight("Latest Alejandra release:", version);
  return version;
}

// authenticates the requests to GitHub when there's a token, since
// unauthenticated ones get rate limited on the runners' shared IPs
function getGitHubHeaders(): Record<string, string> {
  const token = Deno.env.get("GITHUB_TOKEN");
  return token ? { authorization: `Bearer ${token}` } : {};
}
