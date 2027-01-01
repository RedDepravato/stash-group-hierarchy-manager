// Stash's plugin source: dist/index.yml and the zip it points to. Written only when a file in plugin/ has changed,
// so the version and date stay the same for the same plugin.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { crc32, deflateRawSync } from "node:zlib";

const FILES = ["NOTICES.txt", "changelog.py", "group-manager.css", "group-manager.js", "group-manager.yml"];
const at = (p) => new URL(`../${p}`, import.meta.url);

/** A plain zip, every file with the same fixed date. */
function zip(files) {
  const local = [], central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const packed = deflateRawSync(data, { level: 9 });
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); // zip 2.0
    head.writeUInt16LE(8, 4); // deflate
    head.writeUInt16LE(0x21, 8); // 1980-01-01
    head.writeUInt32LE(crc32(data), 10);
    head.writeUInt32LE(packed.length, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(name.length, 22);
    const l = Buffer.concat([Buffer.from("PK\x03\x04"), head, Buffer.from(name), packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from("PK\x01\x02"), Buffer.from([20, 0]), head, tail, Buffer.from(name)]));
    local.push(l);
    offset += l.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(dir.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...local, dir, Buffer.from("PK\x05\x06"), end]);
}

export function packagePlugin() {
  const files = FILES.map((name) => ({ name, data: readFileSync(at(`plugin/${name}`)) }));
  const yml = files.at(-1).data.toString();
  const field = (k) => yml.match(new RegExp(`^${k}: (.*)$`, "m"))[1];
  const hash = createHash("sha256");
  for (const f of files) hash.update(f.name).update(f.data);
  const version = `${field("version")}-${hash.digest("hex").slice(0, 7)}`;
  if (existsSync(at("dist/index.yml")) && readFileSync(at("dist/index.yml"), "utf8").includes(`version: ${version}\n`)) return;
  const data = zip(files);
  mkdirSync(at("dist"), { recursive: true });
  writeFileSync(at("dist/group-manager.zip"), data);
  writeFileSync(
    at("dist/index.yml"),
    `- id: group-manager
  name: ${field("name")}
  metadata:
    description: ${field("description")}
  version: ${version}
  date: ${new Date().toISOString().slice(0, 19).replace("T", " ")}
  path: group-manager.zip
  sha256: ${createHash("sha256").update(data).digest("hex")}
`,
  );
  console.log(`packaged ${version}`);
}
