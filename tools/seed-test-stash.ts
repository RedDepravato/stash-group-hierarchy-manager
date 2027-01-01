// Resets the test Stash (container stash-test, port 9998, or STASH_URL and STASH_CONTAINER) to the demo library: every group, studio, saved filter and plugin
// setting there is replaced (covers: not asked yet). Run: npm run seed-test
import { seed } from "./seed";

const lib = await seed({ url: process.env.STASH_URL ?? "http://localhost:9998", container: process.env.STASH_CONTAINER ?? "stash-test" });
const scenes = Object.values(lib.scenes);
console.log(`groups ${Object.keys(lib.groups).length}, scenes ${scenes.length}, ungrouped ${scenes.filter((s) => !s.groupIds.length).length}, filters ${lib.filters.length}`);
