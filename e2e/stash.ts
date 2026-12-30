// The throwaway Stashes of the end-to-end tests: containers with the built plugin copied in, one per worker
// (gm-e2e-0 on port 9980, …), removed afterwards.
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import type { FullConfig } from "@playwright/test";
import { connect, seed, type Target } from "../tools/seed";

const IMAGE = "stashapp/stash:v0.32.1";
const HOME = "/root/.stash";
const PORT = Number(process.env.E2E_PORT ?? 9980);
export const PLUGIN = `${HOME}/plugins/group-manager`;
export const target = (n: number): Target => ({ url: `http://127.0.0.1:${PORT + n}`, container: `gm-e2e-${n}` });

export const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const run = async (...args: string[]) => (await promisify(execFile)("docker", args)).stdout;

const remove = async () => {
  const ids = docker("ps", "-aq", "--filter", "name=^gm-e2e-[0-9]+$").split("\n").filter(Boolean);
  if (ids.length) await run("rm", "-f", "-v", ...ids);
};

async function create({ url, container }: Target) {
  const port = new URL(url).port;
  await run("run", "-d", "--name", container, "--label", "wud.watch=false", "-p", `127.0.0.1:${port}:9999`, "--entrypoint", "sh", IMAGE, "-c", `mkdir -p /videos ${HOME}/plugins && exec stash`);
  const exec = connect(url);
  for (let i = 0; ; i++) {
    try {
      await exec("{ systemStatus { status } }");
      break;
    } catch (e) {
      if (i > 60) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  await exec("mutation($i: SetupInput!) { setup(input: $i) }", {
    i: {
      configLocation: `${HOME}/config.yml`,
      stashes: [{ path: "/videos", excludeVideo: false, excludeImage: true }],
      databaseFile: "",
      generatedLocation: "/generated",
      cacheLocation: "/cache",
      storeBlobsInDatabase: true,
      blobsLocation: "",
    },
  });
  await run("cp", "plugin", `${container}:${PLUGIN}`);
  await run("exec", container, "rm", "-rf", `${PLUGIN}/log`);
  await exec("mutation { reloadPlugins }");
  const plugins = (await exec("{ plugins { id enabled } }")).plugins as { id: string; enabled: boolean }[];
  if (!plugins.some((p) => p.id === "group-manager" && p.enabled)) throw new Error("Stash didn't load the plugin");
  await seed({ url, container });
}

export default async function start(config: FullConfig) {
  await remove(); // left behind by a run that was killed
  try {
    await Promise.all(Array.from({ length: config.workers }, (_, n) => create(target(n))));
  } catch (e) {
    await remove();
    throw e;
  }
  return remove;
}
