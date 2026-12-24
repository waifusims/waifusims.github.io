// Materialize the virtual router's paths as real HTML files at build time.
//
// GitHub Pages serves `/a/b` from `a/b.html`, so copying the exported shell to
// each known path removes the boot-and-route flash on direct loads. New player
// ids are still handled by the JS router via 404.html; add paths here when a
// route should be served directly.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const OUT = "out";
const shell = readFileSync(join(OUT, "404.html"));

const paths = [
	"uni2",
	"uni2/rankings",
	"uni2/characters",
	"uni2/player",
	"uni2/statistics",
];

for (const p of paths) {
	const file = join(OUT, `${p}.html`);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, shell);
}
console.log(`generated ${paths.length} path shells`);
